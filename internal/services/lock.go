package services

import (
	"context"
	"errors"
	"time"

	"github.com/whatszori/WhatsZori/internal/accounts"
	"github.com/whatszori/WhatsZori/internal/domain"
	"github.com/whatszori/WhatsZori/internal/events"
	"github.com/whatszori/WhatsZori/internal/security"
)

// Lock is the app lock and database encryption (Settings → Privacy → App lock). Its methods are
// the only ones the window may call while WhatsZori is locked.
type Lock struct {
	g    *security.Guard
	acc  *accounts.Manager
	emit events.Emitter
}

func NewLock(g *security.Guard, acc *accounts.Manager, emit events.Emitter) *Lock {
	return &Lock{g: g, acc: acc, emit: emit}
}

func (l *Lock) State() domain.LockState {
	s := l.g.State()
	return domain.LockState{Enabled: s.Enabled, Locked: s.Locked, Encrypted: s.Encrypted, AutoLock: s.AutoLock, Opened: l.acc.Opened()}
}

func (l *Lock) changed() {
	l.emit.Emit(events.LockChanged, domain.LockChangedEvent{Locked: l.g.Locked()})
}

// Unlock checks the password. On a start with encrypted databases it also opens them, which
// takes a moment.
func (l *Lock) Unlock(password string) error {
	key, err := l.g.Unlock(password)
	if err != nil {
		return err
	}
	if !l.acc.Opened() {
		ctx, cancel := context.WithTimeout(context.Background(), 2*time.Minute)
		defer cancel()
		if err := l.acc.Open(ctx, key); err != nil {
			_ = l.g.Lock()
			return err
		}
	}
	l.changed()
	return nil
}

func (l *Lock) Lock() error { return l.g.Lock() }

// Touch is the window saying someone is using it (postpones the auto-lock).
func (l *Lock) Touch() { l.g.Touch() }

// SetPassword turns the lock on (old is empty then) or changes the password.
func (l *Lock) SetPassword(old, password string) error { return l.g.SetPassword(old, password) }

// Disable turns the lock off.
func (l *Lock) Disable(password string) error { return l.g.Disable(password) }

// SetAutoLock sets the idle minutes before locking (0: never).
func (l *Lock) SetAutoLock(minutes int) error { return l.g.SetAutoLock(minutes) }

// SetEncrypted encrypts every account's databases with a key only the password opens, or turns
// that back into plain files. The accounts reconnect; the window reloads after.
func (l *Lock) SetEncrypted(on bool, password string) error {
	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Minute)
	defer cancel()
	if !l.acc.Opened() {
		return errors.New("unlock first")
	}
	if on {
		key, err := l.g.BeginEncryption(password)
		if err != nil {
			return err
		}
		return l.acc.Rekey(ctx, key)
	}
	if err := l.g.CheckDecryption(password); err != nil {
		return err
	}
	if err := l.acc.Rekey(ctx, nil); err != nil {
		return err
	}
	return l.g.EndDecryption()
}
