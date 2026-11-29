// Package transcribe turns voice notes into text on this computer with whisper.cpp. Nothing is
// sent anywhere: the engine (whisper-cli, from whisper.cpp's GitHub releases) and a speech model
// (from whisper.cpp's Hugging Face page) are downloaded once, when the user asks, each checked
// against a SHA-256 pinned here, into <config>/whisper. The window decodes the voice note to
// 16 kHz WAV (the webview has the Opus decoder), and whisper-cli reads that.
//
// Linux: if whisper-cli is already installed (PATH), that one is used and only the model is
// downloaded.
package transcribe

import (
	"archive/tar"
	"archive/zip"
	"bytes"
	"compress/gzip"
	"context"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"fmt"
	"io"
	"net/http"
	"os"
	"os/exec"
	"path"
	"path/filepath"
	"runtime"
	"strings"
	"sync"
	"time"
)

type asset struct {
	URL    string
	SHA256 string
	Size   int64
}

// whisper.cpp build b5907
var engines = map[string]asset{
	"windows": {"https://github.com/ggml-org/whisper.cpp/releases/download/b5907/whisper-bin-x64.zip", "ecca07b277d943e9b9f4712856a144b857271a6b333104e511e1988e80db582b", 9168428},
	"linux":   {"https://github.com/ggml-org/whisper.cpp/releases/download/b5907/whisper-bin-ubuntu-x64.tar.gz", "a6199027fe5b4239c84171d2bca4c0ff44ec86a515494d5a39b237b212d429bd", 10413708},
}

// Models the user can pick: multilingual, bigger is better and slower.
var Models = map[string]asset{
	"base":  {"https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-base.bin", "60ed5bc3dd14eea856493d334349b405782ddcaf0028d4b5df4088345fba2efe", 147951465},
	"small": {"https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-small.bin", "1be3a9b2063867b937e64e2ec7483364a79917e157fa98c5d94b5c1fffea987b", 487601967},
}

type State struct {
	// whisper-cli and a model are there
	Ready bool `json:"ready"`
	// the model in use: base or small
	Model string `json:"model"`
	// downloading now, which model, how far
	Installing bool   `json:"installing"`
	Installed  string `json:"installModel,omitempty"`
	Done       int64  `json:"done"`
	Total      int64  `json:"total"`
	// why the last download failed ("" if it didn't)
	Error string `json:"error,omitempty"`
	// the engine is the one already on the system (Linux)
	System bool `json:"system"`
	// supported on this OS
	Supported bool `json:"supported"`
}

type Progress func(done, total int64)

type Engine struct {
	dir string

	mu         sync.Mutex
	installing bool
	// the download in progress (or the last one), kept so a reopened window can pick it up
	instModel   string
	done, total int64
	lastErr     string
	// one transcription at a time: whisper uses every core
	run sync.Mutex
	// for tests
	client *http.Client
}

func New(dir string) *Engine {
	return &Engine{dir: dir, client: &http.Client{Timeout: 30 * time.Minute}}
}

func (e *Engine) binDir() string   { return filepath.Join(e.dir, "bin") }
func (e *Engine) modelDir() string { return filepath.Join(e.dir, "models") }

func exeName() string {
	if runtime.GOOS == "windows" {
		return "whisper-cli.exe"
	}
	return "whisper-cli"
}

// cli finds whisper-cli: ours, or (Linux) one on PATH.
func (e *Engine) cli() (string, bool) {
	p := filepath.Join(e.binDir(), exeName())
	if _, err := os.Stat(p); err == nil {
		return p, false
	}
	if runtime.GOOS == "linux" {
		if p, err := exec.LookPath("whisper-cli"); err == nil {
			return p, true
		}
	}
	return "", false
}

// model is the downloaded model, the bigger one if both are there.
func (e *Engine) model() (string, string) {
	for _, name := range []string{"small", "base"} {
		p := filepath.Join(e.modelDir(), "ggml-"+name+".bin")
		if _, err := os.Stat(p); err == nil {
			return name, p
		}
	}
	return "", ""
}

func supported() bool {
	_, ok := engines[runtime.GOOS]
	return ok && runtime.GOARCH == "amd64"
}

func (e *Engine) State() State {
	e.mu.Lock()
	s := State{Installing: e.installing, Done: e.done, Total: e.total, Error: e.lastErr}
	if e.installing {
		s.Installed = e.instModel
	}
	e.mu.Unlock()
	cli, system := e.cli()
	name, _ := e.model()
	s.Ready, s.Model, s.System, s.Supported = cli != "" && name != "", name, system, supported()
	return s
}

// Install downloads the engine (unless there is one) and the model, checking both.
func (e *Engine) Install(ctx context.Context, model string, progress Progress) error {
	m, ok := Models[model]
	if !ok {
		return fmt.Errorf("unknown model %q", model)
	}
	if !supported() {
		return errors.New("transcription isn't available on this system")
	}
	e.mu.Lock()
	if e.installing {
		e.mu.Unlock()
		return errors.New("already downloading")
	}
	e.installing, e.instModel, e.done, e.total, e.lastErr = true, model, 0, 0, ""
	e.mu.Unlock()
	track := func(done, total int64) {
		e.mu.Lock()
		e.done, e.total = done, total
		e.mu.Unlock()
		if progress != nil {
			progress(done, total)
		}
	}
	err := e.install(ctx, model, m, track)
	e.mu.Lock()
	e.installing, e.done, e.total = false, 0, 0
	if err != nil {
		e.lastErr = err.Error()
	}
	e.mu.Unlock()
	return err
}

func (e *Engine) install(ctx context.Context, model string, m asset, progress Progress) error {
	var total, base int64
	cli, _ := e.cli()
	eng := engines[runtime.GOOS]
	if cli == "" {
		total += eng.Size
	}
	total += m.Size
	report := func(done int64) {
		if progress != nil {
			progress(base+done, total)
		}
	}
	if cli == "" {
		data, err := e.fetch(ctx, eng, report)
		if err != nil {
			return fmt.Errorf("download whisper.cpp: %w", err)
		}
		if err := e.unpack(eng.URL, data); err != nil {
			return fmt.Errorf("unpack whisper.cpp: %w", err)
		}
		base += eng.Size
	}
	if err := os.MkdirAll(e.modelDir(), 0o755); err != nil {
		return err
	}
	dst := filepath.Join(e.modelDir(), "ggml-"+model+".bin")
	if _, err := os.Stat(dst); err == nil {
		return nil
	}
	return e.fetchTo(ctx, m, dst, report)
}

// Remove deletes the engine and models we downloaded (not halfway through a download).
func (e *Engine) Remove() error {
	e.mu.Lock()
	defer e.mu.Unlock()
	if e.installing {
		return errors.New("wait for the download to finish")
	}
	e.lastErr = ""
	return os.RemoveAll(e.dir)
}

func (e *Engine) get(ctx context.Context, url string) (*http.Response, error) {
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, url, nil)
	if err != nil {
		return nil, err
	}
	req.Header.Set("User-Agent", "WhatsZori")
	res, err := e.client.Do(req)
	if err != nil {
		return nil, err
	}
	if res.StatusCode != http.StatusOK {
		res.Body.Close()
		return nil, fmt.Errorf("HTTP %d", res.StatusCode)
	}
	return res, nil
}

type counter struct {
	n      int64
	report func(int64)
	last   time.Time
}

func (c *counter) Write(p []byte) (int, error) {
	c.n += int64(len(p))
	if time.Since(c.last) > 250*time.Millisecond {
		c.last = time.Now()
		c.report(c.n)
	}
	return len(p), nil
}

// fetch reads a small asset into memory and checks it.
func (e *Engine) fetch(ctx context.Context, a asset, report func(int64)) ([]byte, error) {
	res, err := e.get(ctx, a.URL)
	if err != nil {
		return nil, err
	}
	defer res.Body.Close()
	var buf bytes.Buffer
	h := sha256.New()
	if _, err := io.Copy(io.MultiWriter(&buf, h, &counter{report: report}), io.LimitReader(res.Body, a.Size+1)); err != nil {
		return nil, err
	}
	if hex.EncodeToString(h.Sum(nil)) != a.SHA256 {
		return nil, errors.New("the download doesn't match its checksum")
	}
	return buf.Bytes(), nil
}

// fetchTo streams a big asset (a model) to dst through a temp file, checked before it's kept.
func (e *Engine) fetchTo(ctx context.Context, a asset, dst string, report func(int64)) error {
	res, err := e.get(ctx, a.URL)
	if err != nil {
		return err
	}
	defer res.Body.Close()
	tmp := dst + ".part"
	f, err := os.Create(tmp)
	if err != nil {
		return err
	}
	h := sha256.New()
	_, err = io.Copy(io.MultiWriter(f, h, &counter{report: report}), io.LimitReader(res.Body, a.Size+1))
	if cerr := f.Close(); err == nil {
		err = cerr
	}
	if err == nil && hex.EncodeToString(h.Sum(nil)) != a.SHA256 {
		err = errors.New("the model doesn't match its checksum")
	}
	if err != nil {
		os.Remove(tmp)
		return err
	}
	return os.Rename(tmp, dst)
}

// unpack puts the release's programs and libraries (not its tests) into bin/.
func (e *Engine) unpack(url string, data []byte) error {
	dir := e.binDir()
	_ = os.RemoveAll(dir)
	if err := os.MkdirAll(dir, 0o755); err != nil {
		return err
	}
	keep := func(name string) (string, bool) {
		base := path.Base(name)
		if base == "" || base == "." || strings.HasPrefix(base, "test-") || strings.HasSuffix(name, "/") {
			return "", false
		}
		return base, true
	}
	write := func(name string, r io.Reader, mode os.FileMode) error {
		f, err := os.OpenFile(filepath.Join(dir, name), os.O_CREATE|os.O_WRONLY|os.O_TRUNC, mode)
		if err != nil {
			return err
		}
		_, err = io.Copy(f, io.LimitReader(r, 200<<20))
		if cerr := f.Close(); err == nil {
			err = cerr
		}
		return err
	}
	if strings.HasSuffix(url, ".zip") {
		zr, err := zip.NewReader(bytes.NewReader(data), int64(len(data)))
		if err != nil {
			return err
		}
		for _, f := range zr.File {
			name, ok := keep(f.Name)
			if !ok || f.FileInfo().IsDir() {
				continue
			}
			rc, err := f.Open()
			if err != nil {
				return err
			}
			err = write(name, rc, 0o755)
			rc.Close()
			if err != nil {
				return err
			}
		}
	} else {
		gz, err := gzip.NewReader(bytes.NewReader(data))
		if err != nil {
			return err
		}
		tr := tar.NewReader(gz)
		for {
			h, err := tr.Next()
			if err == io.EOF {
				break
			}
			if err != nil {
				return err
			}
			name, ok := keep(h.Name)
			if !ok {
				continue
			}
			switch h.Typeflag {
			case tar.TypeReg:
				if err := write(name, tr, 0o755); err != nil {
					return err
				}
			case tar.TypeSymlink:
				// libwhisper.so -> libwhisper.so.1: links inside the folder only
				if t := path.Base(h.Linkname); t == h.Linkname {
					_ = os.Remove(filepath.Join(dir, name))
					if err := os.Symlink(t, filepath.Join(dir, name)); err != nil {
						return err
					}
				}
			}
		}
	}
	if _, err := os.Stat(filepath.Join(dir, exeName())); err != nil {
		return errors.New("whisper-cli isn't in the download")
	}
	return nil
}

// Transcribe runs whisper-cli on a 16 kHz mono WAV. lang is a language code or "auto".
func (e *Engine) Transcribe(ctx context.Context, wav []byte, lang string) (string, error) {
	cli, system := e.cli()
	_, model := e.model()
	if cli == "" || model == "" {
		return "", errors.New("download the speech model first (Settings → Chats → Voice notes)")
	}
	if lang == "" {
		lang = "auto"
	}
	if !validLang(lang) {
		return "", fmt.Errorf("bad language %q", lang)
	}
	e.run.Lock()
	defer e.run.Unlock()
	tmp, err := os.CreateTemp("", "wz-voice-*.wav")
	if err != nil {
		return "", err
	}
	defer os.Remove(tmp.Name())
	if _, err := tmp.Write(wav); err != nil {
		tmp.Close()
		return "", err
	}
	tmp.Close()
	threads := max(1, min(runtime.NumCPU()-1, 8))
	cmd := exec.CommandContext(ctx, cli, "-m", model, "-f", tmp.Name(), "-l", lang, "-nt", "-np", "-t", fmt.Sprint(threads))
	cmd.Dir = filepath.Dir(cli)
	if runtime.GOOS == "linux" && !system {
		cmd.Env = append(os.Environ(), "LD_LIBRARY_PATH="+filepath.Dir(cli))
	}
	hideWindow(cmd)
	var out, errb bytes.Buffer
	cmd.Stdout, cmd.Stderr = &out, &errb
	if err := cmd.Run(); err != nil {
		msg := strings.TrimSpace(errb.String())
		if i := strings.LastIndex(msg, "\n"); i >= 0 {
			msg = msg[i+1:]
		}
		return "", fmt.Errorf("whisper failed: %v %s", err, msg)
	}
	return Clean(out.String()), nil
}

func validLang(l string) bool {
	if l == "auto" {
		return true
	}
	if len(l) < 2 || len(l) > 3 {
		return false
	}
	for _, r := range l {
		if r < 'a' || r > 'z' {
			return false
		}
	}
	return true
}

// Clean joins whisper's lines and drops its markers for silence and noise ("[BLANK_AUDIO]",
// "(music)").
func Clean(s string) string {
	var parts []string
	for _, line := range strings.Split(s, "\n") {
		line = strings.TrimSpace(line)
		if line == "" || (strings.HasPrefix(line, "[") && strings.HasSuffix(line, "]")) || (strings.HasPrefix(line, "(") && strings.HasSuffix(line, ")")) {
			continue
		}
		parts = append(parts, line)
	}
	return strings.Join(parts, " ")
}
