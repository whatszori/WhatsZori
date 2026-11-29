package app

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/whatszori/WhatsZori/internal/services"
)

func TestMethodIDsMatchBindings(t *testing.T) {
	// the generated binding for Auth.GetConnState calls $Call.ByID(3337529453)
	if !methodIDs(&services.Auth{})[3337529453] {
		t.Fatal("method ids don't match the ones Wails generates")
	}
}

func TestLockGuard(t *testing.T) {
	locked := true
	h := lockGuard(func() bool { return locked }, map[uint32]bool{42: true}, "/media/")(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.WriteHeader(http.StatusTeapot)
	}))
	call := func(path, body string) int {
		rec := httptest.NewRecorder()
		h.ServeHTTP(rec, httptest.NewRequest(http.MethodPost, path, strings.NewReader(body)))
		return rec.Code
	}
	if call("/wails/runtime", `{"object":0,"method":0,"args":{"call-id":"x","methodID":7,"args":[]}}`) != http.StatusForbidden {
		t.Fatal("a call went through while locked")
	}
	if call("/wails/runtime", `{"object":0,"method":0,"args":{"call-id":"x","methodName":"a.B.C","args":[]}}`) != http.StatusForbidden {
		t.Fatal("a call by name went through while locked")
	}
	if call("/wails/runtime", `{"object":0,"method":0,"args":{"call-id":"x","methodID":42,"args":[]}}`) != http.StatusTeapot {
		t.Fatal("an allowed call was refused")
	}
	if call("/wails/runtime", `{"object":6,"method":0,"args":{"name":"x"}}`) != http.StatusTeapot {
		t.Fatal("a runtime call (not a binding) was refused")
	}
	if call("/media/a.jpg", "") != http.StatusForbidden {
		t.Fatal("media served while locked")
	}
	locked = false
	if call("/wails/runtime", `{"object":0,"method":0,"args":{"call-id":"x","methodID":7,"args":[]}}`) != http.StatusTeapot {
		t.Fatal("a call was refused while unlocked")
	}
}
