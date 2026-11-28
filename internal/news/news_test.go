package news

import (
	"context"
	"net/http"
	"net/http/httptest"
	"testing"
)

func serve(t *testing.T, body string, status int) *httptest.Server {
	t.Helper()
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.WriteHeader(status)
		w.Write([]byte(body))
	}))
	t.Cleanup(srv.Close)
	return srv
}

const body = `{"items":[
 {"id":"b","at":"2026-11-29T10:00:00Z","kind":"security","title":"Patch now","text":"Old versions leak","maxVersion":"0.9.9"},
 {"id":"a","at":"2026-11-28T10:00:00Z","kind":"changelog","text":"*1.0.0* is out","link":"https://github.com/x"},
 {"id":"c","at":"2026-11-30T10:00:00Z","kind":"weird","text":"tip","link":"javascript:alert(1)"},
 {"id":"d","at":"2026-11-30T11:00:00Z","kind":"tips","text":"linux only","platforms":["linux"]}
]}`

func TestFetch(t *testing.T) {
	srv := serve(t, body, 200)
	c := &Client{Current: "1.0.0", URL: srv.URL, GOOS: "windows"}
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

func TestFetchFailsQuietly(t *testing.T) {
	for _, srv := range []*httptest.Server{serve(t, "<html>oops</html>", 200), serve(t, body, 404)} {
		if items, err := (&Client{Current: "1.0.0", URL: srv.URL}).Fetch(context.Background()); err == nil || len(items) != 0 {
			t.Fatalf("got %v, %v", items, err)
		}
	}
}
