package services

import (
	"context"
	"errors"
	"os"
	"path/filepath"
	"time"

	"github.com/whatszori/WhatsZori/internal/accounts"
	"github.com/whatszori/WhatsZori/internal/backup"
	"github.com/whatszori/WhatsZori/internal/domain"
	"github.com/whatszori/WhatsZori/internal/events"
)

// BackupDesktop picks files for the backup service.
type BackupDesktop interface {
	PickSavePath(title, name string) (string, error)
	PickFile(title string) (string, error)
}

// Backup is Settings → Backup: every account in one password-protected file, and back.
type Backup struct {
	acc     *accounts.Manager
	root    string
	version string
	desk    BackupDesktop
	emit    events.Emitter
	restart func() error
}

func NewBackup(acc *accounts.Manager, root, version string, desk BackupDesktop, emit events.Emitter, restart func() error) *Backup {
	return &Backup{acc: acc, root: root, version: version, desk: desk, emit: emit, restart: restart}
}

// Create asks where to save and writes the backup there. Returns the path ("" if cancelled).
func (b *Backup) Create(password string) (string, error) {
	if len([]rune(password)) < backup.MinPassword {
		return "", errors.New("the password needs at least 4 characters")
	}
	name := "WhatsZori-backup-" + time.Now().Format("2006-01-02") + ".wzbackup"
	dst, err := b.desk.PickSavePath("Save backup", name)
	if err != nil || dst == "" {
		return "", err
	}
	tmp := dst + ".part"
	f, err := os.Create(tmp)
	if err != nil {
		return "", err
	}
	src := backup.Source{Root: b.root, Version: b.version, Snapshot: b.acc.Snapshot}
	for id, p := range b.acc.Dirs() {
		rel, err := filepath.Rel(b.root, p.Root)
		if err != nil {
			continue
		}
		if rel == "." {
			rel = ""
		}
		src.Accounts = append(src.Accounts, backup.Account{ID: id, Dir: filepath.ToSlash(rel)})
	}
	last := time.Time{}
	err = backup.Create(context.Background(), f, password, src, func(done, total int64) {
		if time.Since(last) > 200*time.Millisecond {
			last = time.Now()
			b.emit.Emit(events.BackupProgress, domain.BackupProgress{Done: done, Total: total})
		}
	})
	if cerr := f.Close(); err == nil {
		err = cerr
	}
	if err != nil {
		os.Remove(tmp)
		return "", err
	}
	os.Remove(dst)
	if err := os.Rename(tmp, dst); err != nil {
		os.Remove(tmp)
		return "", err
	}
	return dst, nil
}

// Restore asks for a backup file, checks the password and unpacks it; WhatsZori then restarts
// to put it in place (the current data is kept aside). False if nothing was picked.
func (b *Backup) Restore(password string) (bool, error) {
	src, err := b.desk.PickFile("Choose a WhatsZori backup")
	if err != nil || src == "" {
		return false, err
	}
	f, err := os.Open(src)
	if err != nil {
		return false, err
	}
	defer f.Close()
	if _, err := backup.Unpack(context.Background(), f, password, b.root); err != nil {
		return false, err
	}
	go func() {
		time.Sleep(700 * time.Millisecond)
		if err := b.restart(); err != nil {
			b.emit.Emit(events.BackupProgress, domain.BackupProgress{Error: err.Error()})
		}
	}()
	return true, nil
}
