package services

import (
	"context"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/whatszori/WhatsZori/internal/accounts"
	"github.com/whatszori/WhatsZori/internal/domain"
)

// Accounts: several WhatsApp numbers in one WhatsZori. All stay connected; the window shows one.
type Accounts struct{ m *accounts.Manager }

func NewAccounts(m *accounts.Manager) *Accounts { return &Accounts{m: m} }

func (s *Accounts) List() []domain.Account {
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	return s.m.List(ctx)
}

// Add makes a new account and switches to it; the page reloads onto its QR code.
func (s *Accounts) Add() (string, error) {
	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()
	id, err := s.m.Add(ctx)
	if err != nil {
		return "", err
	}
	return id, s.m.Switch(id)
}

// Switch shows another account; the page reloads after this.
func (s *Accounts) Switch(id string) error { return s.m.Switch(id) }

func (s *Accounts) Rename(id, label string) error {
	label = strings.TrimSpace(label)
	if utf8.RuneCountInString(label) > 40 {
		label = string([]rune(label)[:40])
	}
	return s.m.Rename(id, label)
}

// Remove logs an account out and deletes its chats and media from this computer.
func (s *Accounts) Remove(id string) error {
	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()
	return s.m.Remove(ctx, id)
}

// TakePending is the chat a notification of another account asked to open; once.
func (s *Accounts) TakePending() *domain.NotificationOpenEvent { return s.m.TakePending() }
