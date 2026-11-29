// Package backup saves every account (chats, the links to the phones, media), the settings,
// themes, plugins and stickers into one password-encrypted file, and puts such a file back.
//
// A restore can't replace databases that are open, so it unpacks into <config>/.restore and
// WhatsZori restarts; ApplyPending, first thing on start, moves the current data aside into
// .before-restore-<time> and the unpacked data in. The app lock and encryption aren't part of a
// backup (the databases inside are plain, the file itself is encrypted): after a restore they're
// off until turned on again.
package backup

import (
	"archive/tar"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"io/fs"
	"os"
	"path"
	"path/filepath"
	"strings"
	"time"
)

const (
	manifestName = "manifest.json"
	pendingDir   = ".restore"
	stagingDir   = ".restore-tmp"
	asidePrefix  = ".before-restore-"
	// MinPassword is the shortest backup password, in characters
	MinPassword = 4
)

// what a backup holds at the top of the config folder, besides each account's databases
var shared = []string{"settings.json", "themes", "plugins", "stickers"}

// what a restore moves aside (and replaces)
var replaced = []string{"whatszori.db", "session.db", "media", "avatars", "accounts", "settings.json", "themes", "plugins", "stickers", "security.json"}

type Manifest struct {
	App      string    `json:"app"`
	Version  string    `json:"version"`
	Created  time.Time `json:"created"`
	Accounts []string  `json:"accounts"`
}

// Account is one account's folders: where its media and avatars live, relative to the config
// folder ("" for the first account, "accounts/<id>" for the others).
type Account struct {
	ID  string
	Dir string
}

type Source struct {
	Root     string
	Version  string
	Accounts []Account
	// writes plain copies of every account's databases under dir, laid out like Root
	Snapshot func(ctx context.Context, dir string) error
}

// Progress gets bytes written so far and the total expected (roughly).
type Progress func(done, total int64)

// Create writes an encrypted backup of src to w.
func Create(ctx context.Context, w io.Writer, password string, src Source, progress Progress) error {
	if len([]rune(password)) < MinPassword {
		return fmt.Errorf("the password needs at least %d characters", MinPassword)
	}
	snap, err := os.MkdirTemp(src.Root, ".backup-")
	if err != nil {
		return err
	}
	defer os.RemoveAll(snap)
	if err := src.Snapshot(ctx, snap); err != nil {
		return err
	}

	// what goes in: the database copies, each account's media and avatars, the shared folders
	type item struct{ abs, rel string }
	var items []item
	var total int64
	add := func(base, rel string) error {
		abs := filepath.Join(base, filepath.FromSlash(rel))
		return filepath.WalkDir(abs, func(p string, d fs.DirEntry, err error) error {
			if err != nil {
				if errors.Is(err, fs.ErrNotExist) {
					return nil
				}
				return err
			}
			if d.IsDir() || !d.Type().IsRegular() {
				return nil
			}
			r, err := filepath.Rel(base, p)
			if err != nil {
				return err
			}
			if info, err := d.Info(); err == nil {
				total += info.Size()
			}
			items = append(items, item{p, filepath.ToSlash(r)})
			return nil
		})
	}
	if err := add(snap, "."); err != nil {
		return err
	}
	for _, a := range src.Accounts {
		for _, sub := range []string{"media", "avatars"} {
			if err := add(src.Root, path.Join(a.Dir, sub)); err != nil {
				return err
			}
		}
	}
	for _, s := range shared {
		if err := add(src.Root, s); err != nil {
			return err
		}
	}

	enc, err := encrypt(w, password)
	if err != nil {
		return err
	}
	tw := tar.NewWriter(enc)
	m := Manifest{App: "WhatsZori", Version: src.Version, Created: time.Now().UTC()}
	for _, a := range src.Accounts {
		m.Accounts = append(m.Accounts, a.ID)
	}
	raw, _ := json.MarshalIndent(m, "", "  ")
	if err := writeEntry(tw, manifestName, raw); err != nil {
		return err
	}
	var done int64
	for _, it := range items {
		if err := ctx.Err(); err != nil {
			return err
		}
		n, err := writeFile(tw, "data/"+strings.TrimPrefix(it.rel, "./"), it.abs)
		if err != nil {
			return err
		}
		done += n
		if progress != nil {
			progress(done, total)
		}
	}
	if err := tw.Close(); err != nil {
		return err
	}
	return enc.Close()
}

func writeEntry(tw *tar.Writer, name string, data []byte) error {
	if err := tw.WriteHeader(&tar.Header{Name: name, Mode: 0o644, Size: int64(len(data)), ModTime: time.Now()}); err != nil {
		return err
	}
	_, err := tw.Write(data)
	return err
}

func writeFile(tw *tar.Writer, name, abs string) (int64, error) {
	f, err := os.Open(abs)
	if err != nil {
		// a file deleted since the walk (a cache cleanup): skip it
		if errors.Is(err, fs.ErrNotExist) {
			return 0, nil
		}
		return 0, err
	}
	defer f.Close()
	info, err := f.Stat()
	if err != nil {
		return 0, err
	}
	if err := tw.WriteHeader(&tar.Header{Name: name, Mode: 0o644, Size: info.Size(), ModTime: info.ModTime()}); err != nil {
		return 0, err
	}
	return io.CopyN(tw, f, info.Size())
}

// Unpack checks and unpacks a backup into <root>/.restore, ready for the next start. Nothing in
// use is touched.
func Unpack(ctx context.Context, r io.Reader, password, root string) (Manifest, error) {
	var m Manifest
	plain, err := decrypt(r, password)
	if err != nil {
		return m, err
	}
	stage := filepath.Join(root, stagingDir)
	_ = os.RemoveAll(stage)
	if err := os.MkdirAll(stage, 0o755); err != nil {
		return m, err
	}
	ok := false
	defer func() {
		if !ok {
			os.RemoveAll(stage)
		}
	}()
	tr := tar.NewReader(plain)
	seenManifest := false
	for {
		if err := ctx.Err(); err != nil {
			return m, err
		}
		h, err := tr.Next()
		if err == io.EOF {
			break
		}
		if err != nil {
			return m, err
		}
		if h.Typeflag != tar.TypeReg {
			continue
		}
		if h.Name == manifestName {
			if err := json.NewDecoder(io.LimitReader(tr, 1<<20)).Decode(&m); err != nil || m.App != "WhatsZori" {
				return m, errors.New("not a WhatsZori backup")
			}
			seenManifest = true
			continue
		}
		rel, found := strings.CutPrefix(h.Name, "data/")
		if !found || !safeRel(rel) {
			return m, fmt.Errorf("the backup has a bad path: %q", h.Name)
		}
		dst := filepath.Join(stage, "data", filepath.FromSlash(rel))
		if err := os.MkdirAll(filepath.Dir(dst), 0o755); err != nil {
			return m, err
		}
		f, err := os.Create(dst)
		if err != nil {
			return m, err
		}
		_, err = io.Copy(f, tr)
		if cerr := f.Close(); err == nil {
			err = cerr
		}
		if err != nil {
			return m, err
		}
	}
	if !seenManifest {
		return m, errors.New("not a WhatsZori backup")
	}
	if _, err := os.Stat(filepath.Join(stage, "data", "whatszori.db")); err != nil {
		return m, errors.New("the backup has no chats in it")
	}
	raw, _ := json.Marshal(m)
	if err := os.WriteFile(filepath.Join(stage, manifestName), raw, 0o644); err != nil {
		return m, err
	}
	pending := filepath.Join(root, pendingDir)
	_ = os.RemoveAll(pending)
	if err := os.Rename(stage, pending); err != nil {
		return m, err
	}
	ok = true
	return m, nil
}

// safeRel refuses absolute paths and anything climbing out with "..".
func safeRel(rel string) bool {
	if rel == "" || strings.HasPrefix(rel, "/") || strings.Contains(rel, "\\") || strings.Contains(rel, ":") {
		return false
	}
	for _, part := range strings.Split(rel, "/") {
		if part == ".." || part == "" {
			return false
		}
	}
	return true
}

// ApplyPending puts an unpacked backup in place, before anything is opened. The data it
// replaces is moved into .before-restore-<time> (kept; the user can delete it). Returns the
// folder it moved things into, or "" when there was nothing to restore.
func ApplyPending(root string) (string, error) {
	pending := filepath.Join(root, pendingDir)
	if _, err := os.Stat(filepath.Join(pending, manifestName)); err != nil {
		_ = os.RemoveAll(filepath.Join(root, stagingDir))
		return "", nil
	}
	aside := filepath.Join(root, asidePrefix+time.Now().Format("2006-01-02-150405"))
	if err := os.MkdirAll(aside, 0o755); err != nil {
		return "", err
	}
	for _, name := range replaced {
		for _, sfx := range []string{"", "-wal", "-shm"} {
			if sfx != "" && !strings.HasSuffix(name, ".db") {
				continue
			}
			src := filepath.Join(root, name+sfx)
			if _, err := os.Lstat(src); err != nil {
				continue
			}
			if err := os.Rename(src, filepath.Join(aside, name+sfx)); err != nil {
				return aside, fmt.Errorf("move %s aside: %w", name, err)
			}
		}
	}
	entries, err := os.ReadDir(filepath.Join(pending, "data"))
	if err != nil {
		return aside, err
	}
	for _, e := range entries {
		if err := os.Rename(filepath.Join(pending, "data", e.Name()), filepath.Join(root, e.Name())); err != nil {
			return aside, fmt.Errorf("put %s in place: %w", e.Name(), err)
		}
	}
	return aside, os.RemoveAll(pending)
}
