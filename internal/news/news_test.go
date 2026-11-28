package news

import (
	"context"
	"crypto/ed25519"
	"crypto/rand"
	"encoding/base64"
	"net/http"
	"net/http/httptest"
	"testing"
)

func serve(t *testing.T, body []byte, sig []byte) *httptest.Server {
	t.Helper()
	mux := http.NewServeMux()
	mux.HandleFunc("/news.json", func(w http.ResponseWriter, r *http.Request) { w.Write(body) })
	mux.HandleFunc("/news.json.sig", func(w http.ResponseWriter, r *http.Request) {
		w.Write([]byte(base64.StdEncoding.EncodeToString(sig)))
	})
	srv := httptest.NewServer(mux)
	t.Cleanup(srv.Close)
	return srv
}

const body = `{"version":1,"items":[
 {"id":"b","at":"2026-11-29T10:00:00Z","kind":"security","title":"Patch now","text":"Old versions leak","maxVersion":"0.9.9"},
 {"id":"a","at":"2026-11-28T10:00:00Z","kind":"changelog","text":"*1.0.0* is out","link":"https://github.com/x"},
 {"id":"c","at":"2026-11-30T10:00:00Z","kind":"weird","text":"tip","link":"javascript:alert(1)"},
 {"id":"d","at":"2026-11-30T11:00:00Z","kind":"tips","text":"linux only","platforms":["linux"]}
]}`

func TestFetch(t *testing.T) {
	pub, priv, _ := ed25519.GenerateKey(rand.Reader)
	srv := serve(t, []byte(body), ed25519.Sign(priv, []byte(body)))
	c := &Client{Current: "1.0.0", URL: srv.URL + "/news.json", Key: pub, GOOS: "windows"}
	items, err := c.Fetch(context.Background())
	if err != nil {
		t.Fatal(err)
	}
	// b is for old versions only, d for linux; c's unknown kind becomes a tip and loses its link
	if len(items) != 2 || items[0].ID != "a" || items[1].ID != "c" || items[1].Kind != "tips" || items[1].Link != "" {
		t.Fatalf("items: %+v", items)
	}
	c.Current = "0.2.1"
	if items, _ := c.Fetch(context.Background()); len(items) != 3 {
		t.Fatalf("old version should see the security notice: %+v", items)
	}
}

func TestFetchRefusesUnsigned(t *testing.T) {
	pub, _, _ := ed25519.GenerateKey(rand.Reader)
	_, other, _ := ed25519.GenerateKey(rand.Reader)
	srv := serve(t, []byte(body), ed25519.Sign(other, []byte(body)))
	c := &Client{Current: "1.0.0", URL: srv.URL + "/news.json", Key: pub}
	if _, err := c.Fetch(context.Background()); err == nil {
		t.Fatal("accepted a feed signed by someone else")
	}
}
