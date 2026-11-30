package ingest

import (
	"context"
	"testing"
	"time"

	waBinary "go.mau.fi/whatsmeow/binary"
	"go.mau.fi/whatsmeow/types"
	"go.mau.fi/whatsmeow/types/events"

	"github.com/whatszori/WhatsZori/internal/domain"
	"github.com/whatszori/WhatsZori/internal/store/repo"
)

type callNotifier struct {
	fakeNotifier
	calls []domain.Call
	live  []bool
}

func (f *callNotifier) Call(c domain.Call, live bool) {
	f.calls = append(f.calls, c)
	f.live = append(f.live, live)
}

func meta(id string, from types.JID, at time.Time) types.BasicCallMeta {
	return types.BasicCallMeta{From: from, CallCreator: from, CallID: id, Timestamp: at}
}

func TestCalls(t *testing.T) {
	ctx := context.Background()
	e := newEnv(t)
	n := &callNotifier{}
	e.in.notify = n
	e.in.now = func() time.Time { return clock }
	repo.SetContactName(ctx, e.db, alice.String(), "Alice", "Alice", 0)

	// a video call rings, then the caller gives up: missed
	video := &waBinary.Node{Tag: "offer", Content: []waBinary.Node{{Tag: "audio"}, {Tag: "video"}}}
	e.handle(t, &events.CallOffer{BasicCallMeta: meta("C1", alice, clock), Data: video})
	e.handle(t, &events.CallOffer{BasicCallMeta: meta("C1", alice, clock), Data: video}) // a repeat
	e.handle(t, &events.CallTerminate{BasicCallMeta: meta("C1", alice, clock.Add(20*time.Second))})
	if len(n.calls) != 2 {
		t.Fatalf("notified %d times, want ringing + missed", len(n.calls))
	}
	if c := n.calls[0]; c.State != repo.CallRinging || !c.Video || c.FromName != "Alice" || !n.live[0] {
		t.Errorf("ringing: %+v live=%v", c, n.live[0])
	}
	if c := n.calls[1]; c.State != repo.CallMissed || c.EndedAt == 0 {
		t.Errorf("missed: %+v", c)
	}

	// declined on the phone: declined, not missed, and nothing to catch up on
	e.handle(t, &events.CallOffer{BasicCallMeta: meta("C2", alice, clock)})
	e.handle(t, &events.CallReject{BasicCallMeta: meta("C2", me, clock)})
	e.handle(t, &events.CallTerminate{BasicCallMeta: meta("C2", alice, clock)})
	if c, _ := repo.GetCall(ctx, e.db, "C2"); c.State != repo.CallDeclined || !c.Seen || c.Video {
		t.Errorf("declined: %+v", c)
	}

	// answered on the phone, then over
	e.handle(t, &events.CallOffer{BasicCallMeta: meta("C3", alice, clock)})
	e.handle(t, &events.CallAccept{BasicCallMeta: meta("C3", me, clock)})
	if c, _ := repo.GetCall(ctx, e.db, "C3"); c.State != repo.CallAnswered || c.EndedTS != 0 {
		t.Errorf("answered: %+v", c)
	}
	e.handle(t, &events.CallTerminate{BasicCallMeta: meta("C3", alice, clock.Add(time.Minute))})
	if c, _ := repo.GetCall(ctx, e.db, "C3"); c.State != repo.CallEnded || c.EndedTS == 0 {
		t.Errorf("ended: %+v", c)
	}

	// from the offline backlog: logged, but not "ringing now"
	before := len(n.calls)
	e.handle(t, &events.CallOffer{BasicCallMeta: meta("C4", alice, clock.Add(-time.Hour))})
	if len(n.calls) != before+1 || n.live[before] {
		t.Errorf("an hour-old call rang live")
	}

	// our own call from the phone isn't a call to us; an end for an unknown call does nothing
	e.handle(t, &events.CallOffer{BasicCallMeta: meta("C5", me, clock)})
	e.handle(t, &events.CallTerminate{BasicCallMeta: meta("NOPE", alice, clock)})
	if _, err := repo.GetCall(ctx, e.db, "C5"); err != repo.ErrNotFound {
		t.Error("our own call went into the log")
	}

	// a group call
	group := types.NewJID("120363000000000001", types.GroupServer)
	e.handle(t, &events.CallOfferNotice{BasicCallMeta: types.BasicCallMeta{From: alice, CallCreator: alice, CallID: "G1", Timestamp: clock, GroupJID: group}, Media: "audio", Type: "group"})
	if c, _ := repo.GetCall(ctx, e.db, "G1"); !c.Group || c.ChatJID != group.String() || c.FromJID != alice.String() {
		t.Errorf("group call: %+v", c)
	}

	// the log: newest first; one never ended counts as missed after a while
	e.handle(t, &events.CallOffer{BasicCallMeta: meta("OLD", alice, clock.Add(-24*time.Hour))})
	if err := repo.RingOut(ctx, e.db, clock.UnixMilli()); err != nil {
		t.Fatal(err)
	}
	if c, _ := repo.GetCall(ctx, e.db, "OLD"); c.State != repo.CallMissed {
		t.Errorf("a call left ringing a day ago: %s", c.State)
	}
	n0, _ := repo.MissedUnseen(ctx, e.db)
	if n0 < 2 {
		t.Errorf("missed unseen = %d", n0)
	}
	repo.CallsSeen(ctx, e.db)
	if n1, _ := repo.MissedUnseen(ctx, e.db); n1 != 0 {
		t.Errorf("still %d unseen after opening the log", n1)
	}
	if len(e.rec.take("call:update")) == 0 {
		t.Error("no call:update event for the window")
	}
}
