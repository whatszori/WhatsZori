package backup

import (
	"bytes"
	"context"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func init() { defaultParams = params{Time: 1, Memory: 1024, Threads: 1} }

func write(t *testing.T, path, data string) {
	t.Helper()
	os.MkdirAll(filepath.Dir(path), 0o755)
	if err := os.WriteFile(path, []byte(data), 0o644); err != nil {
		t.Fatal(err)
	}
}

func read(path string) string {
	b, _ := os.ReadFile(path)
	return string(b)
}

func TestBackupRoundTrip(t *testing.T) {
	ctx := context.Background()
	root := t.TempDir()
	write(t, filepath.Join(root, "settings.json"), `{"app":1}`)
	write(t, filepath.Join(root, "media", "a.jpg"), "photo")
	write(t, filepath.Join(root, "accounts", "17", "media", "b.jpg"), "shop photo")
	write(t, filepath.Join(root, "themes", "x.css"), "body{}")
	write(t, filepath.Join(root, "security.json"), `{"check":"x"}`)
	src := Source{
		Root: root, Version: "1.2.0",
		Accounts: []Account{{ID: "main", Dir: ""}, {ID: "17", Dir: "accounts/17"}},
		Snapshot: func(_ context.Context, dir string) error {
			write(t, filepath.Join(dir, "whatszori.db"), "main db")
			write(t, filepath.Join(dir, "session.db"), "main keys")
			write(t, filepath.Join(dir, "accounts", "17", "whatszori.db"), "shop db")
			return nil
		},
	}
	var buf bytes.Buffer
	if err := Create(ctx, &buf, "пароль", src, nil); err != nil {
		t.Fatal(err)
	}
	if bytes.Contains(buf.Bytes(), []byte("main keys")) || bytes.Contains(buf.Bytes(), []byte("photo")) {
		t.Fatal("the backup isn't encrypted")
	}

	// into a fresh install
	dst := t.TempDir()
	write(t, filepath.Join(dst, "whatszori.db"), "old db")
	write(t, filepath.Join(dst, "security.json"), `{"check":"old"}`)
	if _, err := Unpack(ctx, bytes.NewReader(buf.Bytes()), "wrong", dst); err != ErrWrongPassword {
		t.Fatalf("wrong password: %v", err)
	}
	m, err := Unpack(ctx, bytes.NewReader(buf.Bytes()), "пароль", dst)
	if err != nil {
		t.Fatal(err)
	}
	if len(m.Accounts) != 2 || m.Version != "1.2.0" {
		t.Fatalf("manifest: %+v", m)
	}
	if read(filepath.Join(dst, "whatszori.db")) != "old db" {
		t.Fatal("unpacking touched the data in use")
	}
	aside, err := ApplyPending(dst)
	if err != nil {
		t.Fatal(err)
	}
	for f, want := range map[string]string{
		"whatszori.db": "main db", "session.db": "main keys", "media/a.jpg": "photo",
		"accounts/17/whatszori.db": "shop db", "accounts/17/media/b.jpg": "shop photo",
		"themes/x.css": "body{}", "settings.json": `{"app":1}`,
	} {
		if got := read(filepath.Join(dst, filepath.FromSlash(f))); got != want {
			t.Fatalf("%s = %q, want %q", f, got, want)
		}
	}
	if _, err := os.Stat(filepath.Join(dst, "security.json")); err == nil {
		t.Fatal("the old lock stayed after a restore")
	}
	if read(filepath.Join(aside, "whatszori.db")) != "old db" {
		t.Fatal("the replaced data wasn't kept aside")
	}
	if a2, _ := ApplyPending(dst); a2 != "" {
		t.Fatal("applied twice")
	}

	// cut short
	if _, err := Unpack(ctx, bytes.NewReader(buf.Bytes()[:buf.Len()-10]), "пароль", t.TempDir()); err == nil {
		t.Fatal("a truncated backup was accepted")
	}
}

func TestSafeRel(t *testing.T) {
	for _, bad := range []string{"../x", "a/../../x", "/etc/passwd", "C:/x", `a\b`, ""} {
		if safeRel(bad) {
			t.Fatalf("%q passed", bad)
		}
	}
	if !safeRel("accounts/17/media/x.jpg") || strings.Contains("x", "/") {
		t.Fatal("a good path was refused")
	}
}
