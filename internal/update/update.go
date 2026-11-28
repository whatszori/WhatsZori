// Package update checks GitHub for a newer WhatsZori release and, when asked, puts it in place of
// the running program. Nothing is downloaded or replaced unless the user presses "Update".
//
// A download is only used when its SHA-256 matches the release's SHA256SUMS.txt. The running file
// is swapped by renames (Windows lets a running exe be renamed, not overwritten): the old one
// becomes "<name>.old" and is removed on the next start.
package update

import (
	"archive/tar"
	"bufio"
	"compress/gzip"
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"os"
	"path/filepath"
	"runtime"
	"strconv"
	"strings"
	"time"

	"github.com/whatszori/WhatsZori/internal/domain"
)

const (
	Repo        = "whatszori/WhatsZori"
	releasesAPI = "https://api.github.com/repos/" + Repo + "/releases/latest"
	// the biggest download we accept (the exe is ~30 MB)
	maxDownload = 300 << 20
)

type asset struct {
	Name string `json:"name"`
	URL  string `json:"browser_download_url"`
	Size int64  `json:"size"`
}

type release struct {
	Tag     string  `json:"tag_name"`
	Name    string  `json:"name"`
	Body    string  `json:"body"`
	URL     string  `json:"html_url"`
	Draft   bool    `json:"draft"`
	Pre     bool    `json:"prerelease"`
	Assets  []asset `json:"assets"`
	Created string  `json:"published_at"`
}

type Updater struct {
	Current string
	HTTP    *http.Client
	// the running program's path; os.Executable in the app
	Exe func() (string, error)
	// for tests: where the latest release is described
	API  string
	GOOS string
}

func (u *Updater) client() *http.Client {
	if u.HTTP != nil {
		return u.HTTP
	}
	return &http.Client{Timeout: 10 * time.Minute}
}

func (u *Updater) goos() string {
	if u.GOOS != "" {
		return u.GOOS
	}
	return runtime.GOOS
}

func (u *Updater) get(ctx context.Context, url string) (*http.Response, error) {
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, url, nil)
	if err != nil {
		return nil, err
	}
	req.Header.Set("User-Agent", "WhatsZori/"+u.Current)
	req.Header.Set("Accept", "application/vnd.github+json")
	res, err := u.client().Do(req)
	if err != nil {
		return nil, err
	}
	if res.StatusCode != http.StatusOK {
		res.Body.Close()
		return nil, fmt.Errorf("%s answered %s", req.URL.Host, res.Status)
	}
	return res, nil
}

func (u *Updater) latest(ctx context.Context) (release, error) {
	api := u.API
	if api == "" {
		api = releasesAPI
	}
	res, err := u.get(ctx, api)
	if err != nil {
		return release{}, err
	}
	defer res.Body.Close()
	var r release
	if err := json.NewDecoder(io.LimitReader(res.Body, 4<<20)).Decode(&r); err != nil {
		return release{}, fmt.Errorf("couldn't read the release: %w", err)
	}
	return r, nil
}

// assetName is the file of a release this platform runs.
func (u *Updater) assetName(version string) string {
	switch u.goos() {
	case "windows":
		return "WhatsZori-" + version + "-windows-x64.exe"
	case "linux":
		return "WhatsZori-" + version + "-linux-x64.tar.gz"
	}
	return ""
}

// canReplace: the running file can be swapped (a portable exe or our tarball's binary, not a
// distro package under /usr).
func (u *Updater) canReplace() bool {
	exe, err := u.exe()
	if err != nil {
		return false
	}
	f, err := os.CreateTemp(filepath.Dir(exe), ".wz-update-*")
	if err != nil {
		return false
	}
	name := f.Name()
	f.Close()
	os.Remove(name)
	return true
}

func (u *Updater) exe() (string, error) {
	get := u.Exe
	if get == nil {
		get = os.Executable
	}
	p, err := get()
	if err != nil {
		return "", err
	}
	if r, err := filepath.EvalSymlinks(p); err == nil {
		p = r
	}
	return p, nil
}

// Check asks GitHub for the latest release.
func (u *Updater) Check(ctx context.Context) (domain.UpdateInfo, error) {
	r, err := u.latest(ctx)
	if err != nil {
		return domain.UpdateInfo{Current: u.Current}, err
	}
	v := strings.TrimPrefix(r.Tag, "v")
	info := domain.UpdateInfo{Current: u.Current, Latest: v, Notes: r.Body, URL: r.URL, CheckedAt: time.Now().UnixMilli()}
	if r.Draft || r.Pre || Compare(v, u.Current) <= 0 {
		return info, nil
	}
	info.Available = true
	name := u.assetName(v)
	for _, a := range r.Assets {
		if a.Name == name {
			info.Size = a.Size
			info.CanInstall = u.canReplace()
		}
	}
	return info, nil
}

// Progress reports a download: bytes done of total (0 when unknown).
type Progress func(done, total int64)

// Install downloads the latest release for this platform, checks it against SHA256SUMS.txt and
// puts it where the running program is. It returns that path; the caller restarts into it.
func (u *Updater) Install(ctx context.Context, progress Progress) (string, error) {
	r, err := u.latest(ctx)
	if err != nil {
		return "", err
	}
	v := strings.TrimPrefix(r.Tag, "v")
	if Compare(v, u.Current) <= 0 {
		return "", errors.New("this is already the newest version")
	}
	name := u.assetName(v)
	var file, sums *asset
	for i := range r.Assets {
		switch r.Assets[i].Name {
		case name:
			file = &r.Assets[i]
		case "SHA256SUMS.txt":
			sums = &r.Assets[i]
		}
	}
	if file == nil {
		return "", fmt.Errorf("the release has no %s", name)
	}
	if sums == nil {
		return "", errors.New("the release has no checksums, so it can't be checked; download it from the release page")
	}
	want, err := u.checksum(ctx, sums.URL, name)
	if err != nil {
		return "", err
	}
	exe, err := u.exe()
	if err != nil {
		return "", err
	}
	dir := filepath.Dir(exe)
	tmp, err := os.CreateTemp(dir, ".wz-update-*")
	if err != nil {
		return "", fmt.Errorf("can't write next to WhatsZori: %w", err)
	}
	defer os.Remove(tmp.Name())
	if err := u.download(ctx, file.URL, file.Size, tmp, want, progress); err != nil {
		tmp.Close()
		return "", err
	}
	tmp.Close()

	newBin := tmp.Name()
	if strings.HasSuffix(name, ".tar.gz") {
		bin, err := extractBinary(newBin, dir)
		if err != nil {
			return "", err
		}
		defer os.Remove(bin)
		newBin = bin
	}
	if err := os.Chmod(newBin, 0o755); err != nil {
		return "", err
	}
	return exe, swap(exe, newBin)
}

func (u *Updater) checksum(ctx context.Context, url, name string) (string, error) {
	res, err := u.get(ctx, url)
	if err != nil {
		return "", fmt.Errorf("couldn't get the checksums: %w", err)
	}
	defer res.Body.Close()
	sc := bufio.NewScanner(io.LimitReader(res.Body, 1<<20))
	for sc.Scan() {
		f := strings.Fields(sc.Text())
		if len(f) == 2 && strings.TrimPrefix(f[1], "*") == name && len(f[0]) == 64 {
			return strings.ToLower(f[0]), nil
		}
	}
	return "", fmt.Errorf("the checksums don't list %s", name)
}

func (u *Updater) download(ctx context.Context, url string, size int64, w io.Writer, want string, progress Progress) error {
	res, err := u.get(ctx, url)
	if err != nil {
		return fmt.Errorf("download failed: %w", err)
	}
	defer res.Body.Close()
	if size <= 0 {
		size = res.ContentLength
	}
	h := sha256.New()
	buf := make([]byte, 256<<10)
	var done int64
	for {
		n, err := res.Body.Read(buf)
		if n > 0 {
			done += int64(n)
			if done > maxDownload {
				return errors.New("the download is far bigger than expected")
			}
			h.Write(buf[:n])
			if _, werr := w.Write(buf[:n]); werr != nil {
				return werr
			}
			if progress != nil {
				progress(done, size)
			}
		}
		if err == io.EOF {
			break
		}
		if err != nil {
			return fmt.Errorf("download failed: %w", err)
		}
	}
	if got := hex.EncodeToString(h.Sum(nil)); got != want {
		return errors.New("the download doesn't match its checksum; nothing was changed")
	}
	return nil
}

// extractBinary takes the WhatsZori binary out of our Linux tarball into dir.
func extractBinary(tarball, dir string) (string, error) {
	f, err := os.Open(tarball)
	if err != nil {
		return "", err
	}
	defer f.Close()
	gz, err := gzip.NewReader(f)
	if err != nil {
		return "", err
	}
	tr := tar.NewReader(gz)
	for {
		h, err := tr.Next()
		if err == io.EOF {
			return "", errors.New("the archive has no WhatsZori binary")
		}
		if err != nil {
			return "", err
		}
		if h.Typeflag != tar.TypeReg || filepath.Base(h.Name) != "WhatsZori" {
			continue
		}
		out, err := os.CreateTemp(dir, ".wz-update-bin-*")
		if err != nil {
			return "", err
		}
		if _, err := io.Copy(out, io.LimitReader(tr, maxDownload)); err != nil {
			out.Close()
			os.Remove(out.Name())
			return "", err
		}
		out.Close()
		return out.Name(), nil
	}
}

// swap puts newBin where exe is, keeping the old one as exe+".old" until the next start.
func swap(exe, newBin string) error {
	old := exe + ".old"
	_ = os.Remove(old)
	if err := os.Rename(exe, old); err != nil {
		return fmt.Errorf("couldn't move the running WhatsZori aside: %w", err)
	}
	if err := os.Rename(newBin, exe); err != nil {
		// put the old one back
		_ = os.Rename(old, exe)
		return fmt.Errorf("couldn't put the new version in place: %w", err)
	}
	return nil
}

// Cleanup removes what the last update left (the old program), quietly.
func Cleanup() {
	if exe, err := os.Executable(); err == nil {
		_ = os.Remove(exe + ".old")
	}
}

// Compare compares versions like "1.2.3" and "1.2.3-beta.1": -1, 0 or 1. A pre-release sorts
// before its release.
func Compare(a, b string) int {
	pa, preA, _ := strings.Cut(strings.TrimPrefix(a, "v"), "-")
	pb, preB, _ := strings.Cut(strings.TrimPrefix(b, "v"), "-")
	as, bs := strings.Split(pa, "."), strings.Split(pb, ".")
	for i := 0; i < max(len(as), len(bs)); i++ {
		var x, y int
		if i < len(as) {
			x, _ = strconv.Atoi(as[i])
		}
		if i < len(bs) {
			y, _ = strconv.Atoi(bs[i])
		}
		if x != y {
			if x < y {
				return -1
			}
			return 1
		}
	}
	switch {
	case preA == preB:
		return 0
	case preA == "":
		return 1
	case preB == "":
		return -1
	case preA < preB:
		return -1
	}
	return 1
}
