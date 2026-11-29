package services

import (
	"context"
	"time"

	"go.mau.fi/whatsmeow/types"

	"github.com/whatszori/WhatsZori/internal/core"
	"github.com/whatszori/WhatsZori/internal/domain"
	"github.com/whatszori/WhatsZori/internal/store/repo"
	"github.com/whatszori/WhatsZori/internal/uploads"
)

// Status is the status updates screen. Everything WhatsApp sends to status@broadcast is kept,
// deleted ones too, with their media.
type Status struct {
	c       func() *core.Core
	picker  FilesPicker
	uploads *uploads.Store
}

func NewStatus(c func() *core.Core, picker FilesPicker, up *uploads.Store) *Status {
	return &Status{c: c, picker: picker, uploads: up}
}

// PostText posts a text status on a coloured background (0xAARRGGBB) in one of WhatsApp's
// fonts (0..9).
func (s *Status) PostText(text string, background, color uint32, font int) (domain.Message, error) {
	ctx, cancel := context.WithTimeout(context.Background(), time.Minute)
	defer cancel()
	return s.c().Sender.PostTextStatus(ctx, text, background, color, font)
}

// PickPhoto opens the file dialog for a status photo; nil when cancelled. It waits in the
// uploads until PostPhoto or the window drops it (Messages.DropAttachment).
func (s *Status) PickPhoto() (*uploads.Item, error) {
	if s.picker == nil || s.uploads == nil {
		return nil, errNoPicker
	}
	paths, err := s.picker.PickFiles("Choose a photo for your status")
	if err != nil || len(paths) == 0 {
		return nil, err
	}
	it, err := s.uploads.AddPath(paths[0])
	if err != nil {
		return nil, err
	}
	return &it, nil
}

// PostPhoto posts a picked photo with an optional caption.
func (s *Status) PostPhoto(token, caption string) (domain.Message, error) {
	if s.uploads == nil {
		return domain.Message{}, errNoPicker
	}
	it, data, err := s.uploads.Read(token)
	if err != nil {
		return domain.Message{}, err
	}
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Minute)
	defer cancel()
	m, err := s.c().Sender.PostPhotoStatus(ctx, it.Name, data, caption)
	if err != nil {
		return domain.Message{}, err
	}
	s.uploads.Drop(token)
	return m, nil
}

// Delete takes one of our statuses down for everyone.
func (s *Status) Delete(pk string) error {
	id, err := parsePK(pk)
	if err != nil {
		return err
	}
	ctx, cancel := call()
	defer cancel()
	m, err := repo.GetMessage(ctx, s.c().DB, id)
	if err != nil {
		return err
	}
	if m.ChatJID != repo.StatusChat || !m.FromMe {
		return errNotStatus
	}
	return s.c().Sender.Revoke(ctx, id)
}

// List returns the last day of statuses, or everything kept when all is set.
func (s *Status) List(all bool) ([]domain.StatusGroup, error) {
	ctx, cancel := call()
	defer cancel()
	var since int64
	if !all {
		since = time.Now().Add(-24 * time.Hour).UnixMilli()
	}
	out, err := s.c().View(ctx).Statuses(ctx, s.c().DB, since)
	if out == nil {
		out = []domain.StatusGroup{}
	}
	return out, err
}

// View records that the user opened a status. With ghost the poster isn't told; without it the
// view receipt goes out unless status ghost mode is on in the settings. sent says whether it did.
func (s *Status) View(pk string, ghost bool) (sent bool, err error) {
	id, err := parsePK(pk)
	if err != nil {
		return false, err
	}
	ctx, cancel := call()
	defer cancel()
	m, err := repo.GetMessage(ctx, s.c().DB, id)
	if err != nil {
		return false, err
	}
	if m.ChatJID != repo.StatusChat {
		return false, errNotStatus
	}
	if err := repo.MarkStatusSeen(ctx, s.c().DB, id, time.Now().UnixMilli()); err != nil {
		return false, err
	}
	if ghost || m.FromMe || m.ReadSent {
		return false, nil
	}
	poster, err := types.ParseJID(m.SenderJID)
	if err != nil {
		return false, err
	}
	sent, err = s.c().Gate.StatusViewed(ctx, poster, m.MsgID, time.UnixMilli(m.TS))
	if sent {
		_ = repo.MarkReadSent(context.Background(), s.c().DB, repo.StatusChat, []string{m.MsgID})
	}
	return sent, err
}
