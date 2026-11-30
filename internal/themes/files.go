package themes

import (
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"regexp"
	"strings"

	"github.com/whatszori/WhatsZori/internal/settings"
)

// Theme files written by the theme editor: plain .css files directly in the themes folder, the
// same as ones dropped there by hand.

// MaxFile is the largest theme file the editor writes or reads
const MaxFile = 512 << 10

var fileName = regexp.MustCompile(`^[A-Za-z0-9][A-Za-z0-9._-]{0,79}\.css$`)

// ValidFile reports whether name is a plain theme file name (no folders, no dots in front).
func ValidFile(name string) error {
	if !fileName.MatchString(name) || strings.Contains(name, "..") {
		return fmt.Errorf("not a theme file name: %q", name)
	}
	return nil
}

func Read(dir, name string) (string, error) {
	if err := ValidFile(name); err != nil {
		return "", err
	}
	data, err := os.ReadFile(filepath.Join(dir, name))
	if err != nil {
		return "", err
	}
	if len(data) > MaxFile {
		return "", errors.New("the theme file is too big for the editor")
	}
	return strings.TrimPrefix(string(data), bom), nil
}

// Write saves a theme file (atomically, so the watcher never sees half of it).
func Write(dir, name, css string) (Info, error) {
	if err := ValidFile(name); err != nil {
		return Info{}, err
	}
	if len(css) > MaxFile {
		return Info{}, fmt.Errorf("a theme can be at most %d KB", MaxFile>>10)
	}
	if err := os.MkdirAll(dir, 0o755); err != nil {
		return Info{}, err
	}
	if err := settings.WriteFileAtomic(filepath.Join(dir, name), []byte(css)); err != nil {
		return Info{}, err
	}
	info := Info{Meta: ParseMeta([]byte(css)), File: name, Hash: Hash([]byte(css))}
	base := strings.TrimSuffix(name, filepath.Ext(name))
	if info.ID == "" {
		info.ID = base
	}
	if info.Name == "" {
		info.Name = base
	}
	return info, nil
}

func Delete(dir, name string) error {
	if err := ValidFile(name); err != nil {
		return err
	}
	err := os.Remove(filepath.Join(dir, name))
	if errors.Is(err, os.ErrNotExist) {
		return nil
	}
	return err
}
