package core

import (
	"context"
	"errors"
	"fmt"
	"time"

	"go.mau.fi/whatsmeow/types"

	"github.com/whatszori/WhatsZori/internal/domain"
	"github.com/whatszori/WhatsZori/internal/events"
	"github.com/whatszori/WhatsZori/internal/store/repo"
)

// DeclineCall declines a call that's ringing. The caller sees it declined, like on the phone.
func (c *Core) DeclineCall(ctx context.Context, id string) error {
	row, err := repo.GetCall(ctx, c.DB, id)
	if err != nil {
		return err
	}
	if row.State != repo.CallRinging {
		return errors.New("the call is already over")
	}
	who := row.Creator
	if who == "" {
		who = row.FromJID
	}
	jid, err := types.ParseJID(who)
	if err != nil {
		return err
	}
	cli, err := c.Mgr.Ready()
	if err != nil {
		return err
	}
	if err := cli.RejectCall(ctx, jid, id); err != nil {
		return fmt.Errorf("couldn't decline: %w", err)
	}
	row, err = repo.SetCallState(ctx, c.DB, id, repo.CallDeclined, time.Now().UnixMilli())
	if err != nil {
		return err
	}
	call, err := c.View(ctx).Call(ctx, c.DB, row)
	if err != nil {
		return err
	}
	c.Emit.Emit(events.CallUpdate, domain.CallUpdateEvent{Call: call})
	c.Notify.Call(call, true)
	return nil
}

// Calls is the call log, newest first. Calls left "ringing" (WhatsZori was closed when they
// ended) count as missed.
func (c *Core) Calls(ctx context.Context, limit int) ([]domain.Call, error) {
	if err := repo.RingOut(ctx, c.DB, time.Now().UnixMilli()); err != nil {
		return nil, err
	}
	rows, err := repo.Calls(ctx, c.DB, limit)
	if err != nil {
		return nil, err
	}
	return c.View(ctx).Calls(ctx, c.DB, rows)
}
