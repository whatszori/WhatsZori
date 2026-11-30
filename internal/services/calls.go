package services

import (
	"time"

	"github.com/whatszori/WhatsZori/internal/core"
	"github.com/whatszori/WhatsZori/internal/domain"
	"github.com/whatszori/WhatsZori/internal/store/repo"
)

// Calls is the call log and "Decline" for a call that's ringing. WhatsZori can't answer calls:
// WhatsApp's linked devices on a computer get the ring but not the call.
type Calls struct {
	c func() *core.Core
}

func NewCalls(c func() *core.Core) *Calls { return &Calls{c: c} }

// List is the newest calls first.
func (s *Calls) List() ([]domain.Call, error) {
	ctx, cancel := call()
	defer cancel()
	return s.c().Calls(ctx, 300)
}

func (s *Calls) Decline(id string) error {
	ctx, cancel := call()
	defer cancel()
	return s.c().DeclineCall(ctx, id)
}

// Seen marks the missed calls as looked at (the call log was opened).
func (s *Calls) Seen() error {
	ctx, cancel := call()
	defer cancel()
	return repo.CallsSeen(ctx, s.c().DB)
}

// Missed is how many missed calls nobody looked at yet, for the badge.
func (s *Calls) Missed() (int, error) {
	ctx, cancel := call()
	defer cancel()
	if err := repo.RingOut(ctx, s.c().DB, time.Now().UnixMilli()); err != nil {
		return 0, err
	}
	return repo.MissedUnseen(ctx, s.c().DB)
}

// Clear empties the call log on this computer.
func (s *Calls) Clear() error {
	ctx, cancel := call()
	defer cancel()
	return repo.ClearCalls(ctx, s.c().DB)
}
