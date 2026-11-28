package update

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"testing"
)

func TestCompare(t *testing.T) {
	for _, c := range []struct {
		a, b string
		want int
	}{
		{"1.0.0", "0.9.9", 1}, {"0.2.1", "0.2.1", 0}, {"v1.10.0", "1.9.0", 1}, {"1.0", "1.0.1", -1},
		{"1.0.0-beta.1", "1.0.0", -1}, {"1.0.0", "1.0.0-rc.1", 1}, {"1.0.0-beta.2", "1.0.0-beta.1", 1},
	} {
		if got := Compare(c.a, c.b); got != c.want {
			t.Errorf("Compare(%q, %q) = %d, want %d", c.a, c.b, got, c.want)
		}
	}
}

func server(t *testing.T, exe []byte, sum string) *httptest.Server {
	t.Helper()
	mux := http.NewServeMux()
	var srv *httptest.Server
	mux.HandleFunc("/latest", func(w http.ResponseWriter, r *http.Request) {
		json.NewEncoder(w).Encode(release{Tag: "v1.0.0", Body: "notes", URL: "https://example.test/r", Assets: []asset{
			{Name: "WhatsZori-1.0.0-windows-x64.exe", URL: srv.URL + "/exe", Size: int64(len(exe))},
			{Name: "SHA256SUMS.txt", URL: srv.URL + "/sums"},
		}})
	})
	mux.HandleFunc("/exe", func(w http.ResponseWriter, r *http.Request) { w.Write(exe) })
	mux.HandleFunc("/sums", func(w http.ResponseWriter, r *http.Request) {
		fmt.Fprintf(w, "%s  WhatsZori-1.0.0-windows-x64.zip\n%s  WhatsZori-1.0.0-windows-x64.exe\n", sum, sum)
	})
	srv = httptest.NewServer(mux)
	t.Cleanup(srv.Close)
	return srv
}

func TestCheckAndInstall(t *testing.T) {
	newExe := []byte("the new program")
	h := sha256.Sum256(newExe)
	srv := server(t, newExe, hex.EncodeToString(h[:]))
	dir := t.TempDir()
	exe := filepath.Join(dir, "WhatsZori.exe")
	os.WriteFile(exe, []byte("the old program"), 0o755)
	u := &Updater{Current: "0.2.1", API: srv.URL + "/latest", GOOS: "windows", Exe: func() (string, error) { return exe, nil }}

	info, err := u.Check(context.Background())
	if err != nil {
		t.Fatal(err)
	}
	if !info.Available || info.Latest != "1.0.0" || !info.CanInstall || info.Size != int64(len(newExe)) {
		t.Fatalf("check: %+v", info)
	}
	var last int64
	if _, err := u.Install(context.Background(), func(done, total int64) { last = done }); err != nil {
		t.Fatal(err)
	}
	if b, _ := os.ReadFile(exe); string(b) != "the new program" || last != int64(len(newExe)) {
		t.Fatalf("installed %q, progress %d", b, last)
	}
	if b, _ := os.ReadFile(exe + ".old"); string(b) != "the old program" {
		t.Fatal("old program not kept aside")
	}

	// up to date now
	u.Current = "1.0.0"
	if info, _ := u.Check(context.Background()); info.Available {
		t.Fatal("offered the same version")
	}
}

func TestInstallRefusesABadChecksum(t *testing.T) {
	srv := server(t, []byte("tampered"), "0000000000000000000000000000000000000000000000000000000000000000")
	dir := t.TempDir()
	exe := filepath.Join(dir, "WhatsZori.exe")
	os.WriteFile(exe, []byte("the old program"), 0o755)
	u := &Updater{Current: "0.2.1", API: srv.URL + "/latest", GOOS: "windows", Exe: func() (string, error) { return exe, nil }}
	if _, err := u.Install(context.Background(), nil); err == nil {
		t.Fatal("installed a file that doesn't match its checksum")
	}
	if b, _ := os.ReadFile(exe); string(b) != "the old program" {
		t.Fatal("the program was changed anyway")
	}
	entries, _ := os.ReadDir(dir)
	if len(entries) != 1 {
		t.Fatalf("left files behind: %d", len(entries))
	}
}
