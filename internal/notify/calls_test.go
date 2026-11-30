package notify

import (
	"strings"
	"testing"

	"github.com/whatszori/WhatsZori/internal/domain"
)

func TestCallNotifications(t *testing.T) {
	h := newHarness()
	var withdrawn []string
	h.c.o.Withdraw = func(chat string) { withdrawn = append(withdrawn, chat) }
	call := domain.Call{ID: "C1", ChatJID: alan.JID, ChatName: "Alan", FromName: "Alan", State: "ringing", Video: true}

	// ringing, even with the window focused: a card with Decline, the call id as PK
	h.focused = true
	h.c.Call(call, true)
	if len(h.sent) != 1 || !h.sent[0].Call || h.sent[0].PK != "C1" || h.sent[0].Title != "Alan" ||
		!strings.Contains(h.sent[0].Body, "video call") {
		t.Fatalf("ringing: %+v", h.sent)
	}
	// from the offline backlog: nothing
	h.c.Call(call, false)
	if len(h.sent) != 1 {
		t.Error("an old call rang")
	}

	// missed: the ringing card goes, a "missed" one without buttons comes
	call.State = "missed"
	h.c.Call(call, true)
	if len(withdrawn) != 1 || len(h.sent) != 2 || h.sent[1].Call || !strings.Contains(h.sent[1].Body, "Missed") {
		t.Errorf("missed: withdrawn=%v sent=%+v", withdrawn, h.sent)
	}

	// answered on the phone: just taken down
	call.State = "answered"
	h.c.Call(call, true)
	if len(h.sent) != 2 || len(withdrawn) != 2 {
		t.Error("answered elsewhere made a notification")
	}

	// previews off: nobody's name
	h.set.Preview = false
	call.State = "ringing"
	h.c.Call(call, true)
	if last := h.sent[len(h.sent)-1]; last.Title != "WhatsZori" || strings.Contains(last.Body, "Alan") || last.Avatar != "" {
		t.Errorf("preview off: %+v", last)
	}
	// notifications off: nothing
	h.set.Enabled = false
	n := len(h.sent)
	h.c.Call(call, true)
	if len(h.sent) != n {
		t.Error("rang with notifications off")
	}
}
