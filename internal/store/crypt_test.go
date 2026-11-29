package store

import (
	"bytes"
	"context"
	"os"
	"path/filepath"
	"testing"
)

func count(t *testing.T, path string, key []byte) int {
	t.Helper()
	db, err := OpenKey(context.Background(), path, key)
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	var n int
	if err := db.QueryRow(`SELECT count(*) FROM chats`).Scan(&n); err != nil {
		t.Fatal(err)
	}
	return n
}

func TestRekey(t *testing.T) {
	ctx := context.Background()
	path := filepath.Join(t.TempDir(), "whatszori.db")
	db, err := Open(ctx, path)
	if err != nil {
		t.Fatal(err)
	}
	if _, err := db.Exec(`INSERT INTO chats (jid, name) VALUES ('a@s.whatsapp.net', 'Анна Секретная')`); err != nil {
		t.Fatal(err)
	}
	db.Close()

	key := bytes.Repeat([]byte{7}, KeyLen)
	if err := Rekey(ctx, path, nil, key); err != nil {
		t.Fatal(err)
	}
	raw, _ := os.ReadFile(path)
	if bytes.Contains(raw, []byte("SQLite format")) || bytes.Contains(raw, []byte("Секретная")) {
		t.Fatal("the encrypted file still reads as plain SQLite")
	}
	if _, err := SQL(ctx, path, nil); err == nil {
		t.Fatal("opened without the key")
	}
	if _, err := SQL(ctx, path, bytes.Repeat([]byte{8}, KeyLen)); err == nil {
		t.Fatal("opened with a wrong key")
	}
	if count(t, path, key) != 1 {
		t.Fatal("rows lost on the way in")
	}

	// full-text search works on the encrypted file
	e, _ := OpenKey(ctx, path, key)
	var hits int
	if err := e.QueryRow(`SELECT count(*) FROM messages_fts WHERE messages_fts MATCH 'привет'`).Scan(&hits); err != nil {
		t.Fatal("fts on an encrypted db:", err)
	}
	// a plain snapshot of the live encrypted database
	snap := filepath.Join(t.TempDir(), "snap.db")
	if err := Snapshot(ctx, e, snap, true); err != nil {
		t.Fatal(err)
	}
	e.Close()
	if count(t, snap, nil) != 1 {
		t.Fatal("the snapshot isn't a plain copy")
	}

	// and of a plain one
	p2 := filepath.Join(t.TempDir(), "p.db")
	pl, _ := Open(ctx, p2)
	if err := Snapshot(ctx, pl, filepath.Join(t.TempDir(), "s2.db"), false); err != nil {
		t.Fatal(err)
	}
	pl.Close()

	if err := Rekey(ctx, path, key, nil); err != nil {
		t.Fatal(err)
	}
	if count(t, path, nil) != 1 {
		t.Fatal("rows lost on the way out")
	}
}
