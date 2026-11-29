package transcribe

import (
	"archive/zip"
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/hex"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"runtime"
	"testing"
)

func TestClean(t *testing.T) {
	got := Clean(" Привет, как дела?\n[BLANK_AUDIO]\n (music)\n Увидимся завтра.\n")
	if got != "Привет, как дела? Увидимся завтра." {
		t.Fatalf("%q", got)
	}
}

func TestInstallChecksAndUnpacks(t *testing.T) {
	if runtime.GOOS != "windows" {
		t.Skip("the zip layout is the Windows one")
	}
	var zbuf bytes.Buffer
	zw := zip.NewWriter(&zbuf)
	for _, n := range []string{"Release/whisper-cli.exe", "Release/whisper.dll", "Release/test-vad.exe"} {
		w, _ := zw.Create(n)
		w.Write([]byte("x"))
	}
	zw.Close()
	model := []byte("model bytes")
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path == "/engine.zip" {
			w.Write(zbuf.Bytes())
			return
		}
		w.Write(model)
	}))
	defer srv.Close()
	sum := func(b []byte) string { s := sha256.Sum256(b); return hex.EncodeToString(s[:]) }
	oldE, oldM := engines["windows"], Models["base"]
	defer func() { engines["windows"], Models["base"] = oldE, oldM }()
	engines["windows"] = asset{srv.URL + "/engine.zip", sum(zbuf.Bytes()), int64(zbuf.Len())}
	Models["base"] = asset{srv.URL + "/m.bin", sum([]byte("something else")), int64(len(model))}

	e := New(t.TempDir())
	if err := e.Install(context.Background(), "base", nil); err == nil {
		t.Fatal("a model with the wrong checksum was kept")
	}
	if s := e.State(); s.Installing || s.Error == "" {
		t.Fatalf("the failure isn't in the state: %+v", s)
	}
	if _, err := os.Stat(filepath.Join(e.binDir(), "test-vad.exe")); err == nil {
		t.Fatal("test programs were unpacked")
	}
	Models["base"] = asset{srv.URL + "/m.bin", sum(model), int64(len(model))}
	// a window opened halfway through sees the download going
	var mid State
	err := e.Install(context.Background(), "base", func(done, total int64) {
		if mid.Total == 0 {
			mid = e.State()
		}
	})
	if err != nil {
		t.Fatal(err)
	}
	if !mid.Installing || mid.Installed != "base" || mid.Total == 0 {
		t.Fatalf("mid-download state: %+v", mid)
	}
	if s := e.State(); !s.Ready || s.Model != "base" || s.Installing || s.Error != "" {
		t.Fatalf("state: %+v", s)
	}
	if _, err := e.Transcribe(context.Background(), []byte("RIFF"), "../x"); err == nil {
		t.Fatal("a bad language went through")
	}
}
