package app

import (
	"bytes"
	"encoding/json"
	"hash/fnv"
	"io"
	"net/http"
	"reflect"
	"strings"

	"github.com/wailsapp/wails/v3/pkg/application"
)

// While WhatsZori is locked, the window may only call a few services (the lock itself, the
// window, the version, the look): everything else is refused here, before Wails runs it, so the
// lock holds even if the page were tampered with. Media and avatars aren't served either.

// method ids are what Wails puts in a call: FNV-1a of "<pkg>.<Type>.<Method>"
func methodIDs(services ...any) map[uint32]bool {
	out := map[uint32]bool{}
	for _, s := range services {
		t := reflect.TypeOf(s)
		named := t
		if named.Kind() == reflect.Pointer {
			named = named.Elem()
		}
		for i := range t.NumMethod() {
			out[fnvID(named.PkgPath()+"."+named.Name()+"."+t.Method(i).Name)] = true
		}
	}
	return out
}

func fnvID(fqn string) uint32 {
	h := fnv.New32a()
	h.Write([]byte(fqn))
	return h.Sum32()
}

// lockGuard refuses calls and files while locked() says so. allowed are the method ids that
// still go through.
func lockGuard(locked func() bool, allowed map[uint32]bool, filePrefixes ...string) application.Middleware {
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			if !locked() {
				next.ServeHTTP(w, r)
				return
			}
			for _, p := range filePrefixes {
				if strings.HasPrefix(r.URL.Path, p) {
					http.Error(w, "locked", http.StatusForbidden)
					return
				}
			}
			if r.URL.Path != "/wails/runtime" {
				next.ServeHTTP(w, r)
				return
			}
			// a big call comes in chunks; nothing the lock screen sends is that big
			if r.Header.Get("x-wails-chunk-id") != "" {
				http.Error(w, "WhatsZori is locked", http.StatusForbidden)
				return
			}
			body, err := io.ReadAll(io.LimitReader(r.Body, 8<<20))
			if err != nil {
				http.Error(w, "bad request", http.StatusBadRequest)
				return
			}
			r.Body = io.NopCloser(bytes.NewReader(body))
			if !callAllowed(body, r, allowed) {
				http.Error(w, "WhatsZori is locked", http.StatusForbidden)
				return
			}
			next.ServeHTTP(w, r)
		})
	}
}

// callAllowed lets through runtime calls that aren't bound-method calls (events, window
// controls) and bound calls whose id is allowed.
func callAllowed(body []byte, r *http.Request, allowed map[uint32]bool) bool {
	var req struct {
		Args json.RawMessage `json:"args"`
	}
	args := json.RawMessage(nil)
	if len(body) > 0 {
		if json.Unmarshal(body, &req) != nil {
			return false
		}
		args = req.Args
	} else if a := r.URL.Query().Get("args"); a != "" {
		args = json.RawMessage(a)
	}
	if len(args) == 0 {
		return true
	}
	var call struct {
		MethodID   *uint32 `json:"methodID"`
		MethodName string  `json:"methodName"`
	}
	if json.Unmarshal(args, &call) != nil {
		// not an object: not a binding call
		return true
	}
	if call.MethodName != "" {
		return false
	}
	if call.MethodID == nil {
		return true
	}
	return allowed[*call.MethodID]
}
