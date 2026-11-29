package accounts

import (
	"context"
	"os"
	"path/filepath"
	"sync"
	"testing"

	"github.com/whatszori/WhatsZori/internal/config"
	"github.com/whatszori/WhatsZori/internal/events"
	"github.com/whatszori/WhatsZori/internal/settings"
)

type rec struct {
	mu    sync.Mutex
	names []string
}

func (r *rec) Emit(name string, _ any) {
	r.mu.Lock()
	r.names = append(r.names, name)
	r.mu.Unlock()
}

func (r *rec) has(name string) bool {
	r.mu.Lock()
	defer r.mu.Unlock()
	for _, n := range r.names {
		if n == name {
			return true
		}
	}
	return false
}

func open(t *testing.T, root string, out events.Emitter) *Manager {
	t.Helper()
	p := config.NewPaths(root)
	if err := p.Ensure(); err != nil {
		t.Fatal(err)
	}
	st, err := settings.Open(p.SettingsFile())
	if err != nil {
		t.Fatal(err)
	}
	m, err := New(context.Background(), Options{Paths: p, Settings: st, Version: "test", NoConnect: true, Out: out})
	if err != nil {
		t.Fatal(err)
	}
	return m
}

func TestAccounts(t *testing.T) {
	root := t.TempDir()
	out := &rec{}
	m := open(t, root, out)
	if len(m.List(context.Background())) != 1 || m.Current() != m.Main() {
		t.Fatal("a new install has one account, the first")
	}
	// the first account keeps the config folder itself
	if _, err := os.Stat(filepath.Join(root, "whatszori.db")); err != nil {
		t.Fatal("main database not in the config folder")
	}

	id, err := m.Add(context.Background())
	if err != nil {
		t.Fatal(err)
	}
	if _, err := os.Stat(filepath.Join(root, "accounts", id, "whatszori.db")); err != nil {
		t.Fatal("the new account has no database of its own")
	}
	if m.Current() != m.Main() {
		t.Fatal("adding switched by itself")
	}

	// a background account's events don't reach the window
	gate{m: m, id: id, out: out}.Emit(events.MsgBatch, nil)
	if out.has(events.MsgBatch) {
		t.Fatal("a background account's message reached the window")
	}
	if err := m.Switch(id); err != nil {
		t.Fatal(err)
	}
	gate{m: m, id: id, out: out}.Emit(events.MsgBatch, nil)
	if !out.has(events.MsgBatch) || m.Current() == m.Main() {
		t.Fatal("the active account's events don't reach the window")
	}
	if err := m.Rename(id, "Shop"); err != nil {
		t.Fatal(err)
	}

	// it all comes back after a restart
	m.Stop()
	m2 := open(t, root, &rec{})
	list := m2.List(context.Background())
	if len(list) != 2 || !list[1].Active || list[1].Label != "Shop" {
		t.Fatalf("after restart: %+v", list)
	}
	if err := m2.Remove(context.Background(), MainID); err == nil {
		t.Fatal("the first account was removed")
	}
	if err := m2.Remove(context.Background(), id); err != nil {
		t.Fatal(err)
	}
	if _, err := os.Stat(filepath.Join(root, "accounts", id)); !os.IsNotExist(err) {
		t.Fatal("the removed account's folder is still there")
	}
	if len(m2.List(context.Background())) != 1 || m2.Current() != m2.Main() {
		t.Fatal("after removing, the first account is shown")
	}
	m2.Stop()
}

func TestPrivacyPerAccount(t *testing.T) {
	ctx := context.Background()
	m := open(t, t.TempDir(), &rec{})
	defer m.Stop()
	g := m.Main().Gate.Ghost()
	g.HideOnline = true
	if err := m.Main().SetGhost(ctx, g); err != nil {
		t.Fatal(err)
	}
	id, err := m.Add(ctx)
	if err != nil {
		t.Fatal(err)
	}
	other := m.cores[id]
	// a new number starts from the first one's ghost mode, then goes its own way
	if !other.Gate.Ghost().HideOnline {
		t.Fatal("a new account didn't start from the first one's ghost mode")
	}
	g2 := other.Gate.Ghost()
	g2.HideOnline = false
	g2.HideTyping = true
	if err := other.SetGhost(ctx, g2); err != nil {
		t.Fatal(err)
	}
	if !m.Main().Gate.Ghost().HideOnline || m.Main().Gate.Ghost().HideTyping {
		t.Fatal("changing one account's ghost mode changed the first one's")
	}
	if _, ok := m.o.Settings.Get(PrivacyKey(id)); !ok {
		t.Fatal("the account's ghost mode wasn't saved under its own key")
	}
	if err := m.Remove(ctx, id); err != nil {
		t.Fatal(err)
	}
	if _, ok := m.o.Settings.Get(PrivacyKey(id)); ok {
		t.Fatal("a removed account's ghost mode stayed in settings")
	}
}

func TestRekeyAndDeferredOpen(t *testing.T) {
	ctx := context.Background()
	root := t.TempDir()
	m := open(t, root, &rec{})
	id, err := m.Add(ctx)
	if err != nil {
		t.Fatal(err)
	}
	key := make([]byte, 32)
	key[0] = 42
	if err := m.Rekey(ctx, key); err != nil {
		t.Fatal(err)
	}
	if !m.Opened() || m.core(id) == nil {
		t.Fatal("accounts not open again after the rekey")
	}
	m.Stop()
	for _, f := range []string{filepath.Join(root, "whatszori.db"), filepath.Join(root, "session.db"), filepath.Join(root, "accounts", id, "whatszori.db")} {
		raw, _ := os.ReadFile(f)
		if len(raw) < 16 || string(raw[:15]) == "SQLite format 3" {
			t.Fatalf("%s isn't encrypted", filepath.Base(f))
		}
	}

	// next start: nothing opens until the key comes
	p := config.NewPaths(root)
	st, _ := settings.Open(p.SettingsFile())
	m2, err := New(ctx, Options{Paths: p, Settings: st, Version: "test", NoConnect: true, Out: &rec{}, Deferred: true})
	if err != nil {
		t.Fatal(err)
	}
	if m2.Opened() || m2.Current() != nil {
		t.Fatal("a deferred manager opened by itself")
	}
	bad := make([]byte, 32)
	if err := m2.Open(ctx, bad); err == nil {
		t.Fatal("opened with a wrong key")
	}
	if err := m2.Open(ctx, key); err != nil {
		t.Fatal(err)
	}
	if len(m2.List(ctx)) != 2 {
		t.Fatal("not every account came back")
	}
	if err := m2.Rekey(ctx, nil); err != nil {
		t.Fatal(err)
	}
	m2.Stop()
	raw, _ := os.ReadFile(filepath.Join(root, "whatszori.db"))
	if string(raw[:15]) != "SQLite format 3" {
		t.Fatal("decrypting left the file encrypted")
	}
}
