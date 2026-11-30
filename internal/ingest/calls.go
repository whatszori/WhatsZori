package ingest

import (
	"context"
	"database/sql"
	"strings"
	"time"

	"go.mau.fi/whatsmeow/types"
	"go.mau.fi/whatsmeow/types/events"

	"github.com/whatszori/WhatsZori/internal/domain"
	evnames "github.com/whatszori/WhatsZori/internal/events"
	"github.com/whatszori/WhatsZori/internal/store/repo"
)

// Calls: WhatsZori can't take a call (that's the phone's job), but it shows one ringing with a
// "Decline" button, says when one was missed and keeps a log.

// CallNotifier hears about calls; the notification center implements it.
type CallNotifier interface {
	// Call is a call that started ringing or ended; live is false for ones from the offline
	// backlog that are long over
	Call(c domain.Call, live bool)
}

const (
	// a call offer older than this is from the offline backlog, not ringing now
	ringingFresh = time.Minute
	// a missed call older than this isn't worth a notification any more
	missedFresh = 10 * time.Minute
)

func (in *Ingester) call(ctx context.Context, evt any) error {
	var out *domain.Call
	err := in.run(ctx, func(tx *sql.Tx, fx *effects) error {
		c, err := in.callChange(ctx, tx, evt)
		if err != nil || c == nil {
			return err
		}
		fx.event(evnames.CallUpdate, domain.CallUpdateEvent{Call: *c})
		out = c
		return nil
	})
	if err != nil || out == nil {
		return err
	}
	if n, ok := in.notify.(CallNotifier); ok {
		now := in.now().UnixMilli()
		live := false
		switch out.State {
		case repo.CallRinging:
			live = now-out.At < ringingFresh.Milliseconds()
		case repo.CallMissed:
			live = now-out.At < missedFresh.Milliseconds()
		default:
			live = true
		}
		n.Call(*out, live)
	}
	return nil
}

func (in *Ingester) callChange(ctx context.Context, tx *sql.Tx, evt any) (*domain.Call, error) {
	var meta types.BasicCallMeta
	state := ""
	switch e := evt.(type) {
	case *events.CallOffer:
		meta = e.BasicCallMeta
		video := false
		if e.Data != nil {
			_, video = e.Data.GetOptionalChildByTag("video")
		}
		return in.callStart(ctx, tx, meta, video, false)
	case *events.CallOfferNotice:
		meta = e.BasicCallMeta
		return in.callStart(ctx, tx, meta, e.Media == "video", e.Type == "group" || !meta.GroupJID.IsEmpty())
	case *events.CallAccept:
		meta, state = e.BasicCallMeta, repo.CallAnswered
	case *events.CallReject:
		meta, state = e.BasicCallMeta, repo.CallDeclined
	case *events.CallTerminate:
		meta, state = e.BasicCallMeta, repo.CallMissed
		// answered somewhere and now over
		if strings.Contains(strings.ToLower(e.Reason), "accept") {
			state = repo.CallEnded
		}
	default:
		return nil, nil
	}
	if meta.CallID == "" {
		return nil, nil
	}
	row, err := repo.SetCallState(ctx, tx, meta.CallID, state, ms(meta.Timestamp))
	if err != nil {
		// an end for a call we never saw start
		if err == repo.ErrNotFound {
			return nil, nil
		}
		return nil, err
	}
	c, err := in.view(ctx).Call(ctx, tx, row)
	return &c, err
}

func (in *Ingester) callStart(ctx context.Context, tx *sql.Tx, meta types.BasicCallMeta, video, group bool) (*domain.Call, error) {
	if meta.CallID == "" {
		return nil, nil
	}
	from := meta.CallCreator
	if from.IsEmpty() {
		from = meta.From
	}
	if !meta.CallCreatorAlt.IsEmpty() && !from.IsEmpty() {
		in.learn(ctx, tx, newEffects(), from, meta.CallCreatorAlt)
	}
	fromKey := in.jids.Key(ctx, from.ToNonAD())
	// our own call from the phone isn't a call to us
	if fromKey == "" || fromKey == in.Me(ctx) {
		return nil, nil
	}
	chat := fromKey
	if !meta.GroupJID.IsEmpty() {
		chat, group = meta.GroupJID.String(), true
	}
	ts := ms(meta.Timestamp)
	if ts == 0 {
		ts = in.now().UnixMilli()
	}
	fresh, err := repo.AddCall(ctx, tx, repo.CallRow{ID: meta.CallID, ChatJID: chat, FromJID: fromKey, Creator: from.ToNonAD().String(), Video: video, Group: group, TS: ts})
	if err != nil || !fresh {
		return nil, err
	}
	row, err := repo.GetCall(ctx, tx, meta.CallID)
	if err != nil {
		return nil, err
	}
	c, err := in.view(ctx).Call(ctx, tx, row)
	return &c, err
}

// blocklist: someone was blocked or unblocked, maybe on the phone
func (in *Ingester) blocklist(ctx context.Context, e *events.Blocklist) {
	var jids []string
	for _, ch := range e.Changes {
		jids = append(jids, in.jids.Key(ctx, ch.JID))
	}
	in.emit.Emit(evnames.BlocklistChanged, domain.BlocklistChangedEvent{JIDs: jids})
}
