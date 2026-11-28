package services

import (
	"context"
	"errors"
	"sync"
	"time"

	"github.com/whatszori/WhatsZori/internal/domain"
	"github.com/whatszori/WhatsZori/internal/events"
	"github.com/whatszori/WhatsZori/internal/update"
)

// Updates checks for a newer WhatsZori and, when the user asks, installs it and restarts.
// Checking on its own (at start and every few hours) is the frontend's call, behind a setting.
type Updates struct {
	u    *update.Updater
	emit events.Emitter
	quit func()

	mu      sync.Mutex
	running bool
}

func NewUpdates(current string, emit events.Emitter, quit func()) *Updates {
	return &Updates{u: &update.Updater{Current: current}, emit: emit, quit: quit}
}

func (s *Updates) Check() (domain.UpdateInfo, error) {
	ctx, cancel := context.WithTimeout(context.Background(), 20*time.Second)
	defer cancel()
	return s.u.Check(ctx)
}

// Install downloads the new version, checks it, swaps it in and restarts into it. Progress comes
// as update:progress events.
func (s *Updates) Install() error {
	s.mu.Lock()
	if s.running {
		s.mu.Unlock()
		return errors.New("an update is already being installed")
	}
	s.running = true
	s.mu.Unlock()
	defer func() {
		s.mu.Lock()
		s.running = false
		s.mu.Unlock()
	}()
	ctx, cancel := context.WithTimeout(context.Background(), 15*time.Minute)
	defer cancel()
	last := time.Time{}
	exe, err := s.u.Install(ctx, func(done, total int64) {
		if time.Since(last) > 150*time.Millisecond || done == total {
			last = time.Now()
			s.emit.Emit(events.UpdateProgress, domain.UpdateProgressEvent{Done: done, Total: total, Phase: "downloading"})
		}
	})
	if err != nil {
		s.emit.Emit(events.UpdateProgress, domain.UpdateProgressEvent{Phase: "failed", Error: err.Error()})
		return err
	}
	s.emit.Emit(events.UpdateProgress, domain.UpdateProgressEvent{Phase: "restarting"})
	if err := update.Start(exe); err != nil {
		return err
	}
	go func() {
		// a moment for the event to reach the window
		time.Sleep(300 * time.Millisecond)
		s.quit()
	}()
	return nil
}
