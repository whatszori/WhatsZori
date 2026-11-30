package notify

import (
	"github.com/whatszori/WhatsZori/internal/domain"
	"github.com/whatszori/WhatsZori/internal/locale"
)

// Call shows a call ringing (with "Decline"), takes that notification down when the call ends,
// and says so when one was missed. live is false for calls from the offline backlog that are
// long over: those only go into the log.
func (c *Center) Call(call domain.Call, live bool) {
	s := c.o.Settings()
	switch call.State {
	case "ringing":
		if !live || !s.Enabled {
			return
		}
		c.send(c.callToast(call, s, true))
	case "missed":
		c.o.Withdraw(call.ChatJID)
		if live && s.Enabled {
			c.send(c.callToast(call, s, false))
		}
	default:
		c.o.Withdraw(call.ChatJID)
	}
}

func (c *Center) callToast(call domain.Call, s Settings, ringing bool) Toast {
	t := Toast{ID: c.nextID(), Chat: call.ChatJID, PK: call.ID, Silent: !s.Sound, Group: call.Group, Call: ringing}
	var what string
	switch {
	case ringing && call.Video:
		what = locale.T("Incoming video call")
	case ringing:
		what = locale.T("Incoming voice call")
	case call.Video:
		what = locale.T("Missed video call")
	default:
		what = locale.T("Missed voice call")
	}
	if !s.Preview {
		// who's calling stays hidden, like a message's sender
		t.Title, t.Body = "WhatsZori", what
		return t
	}
	t.Title = call.ChatName
	t.Body = what
	if call.Group && call.FromName != "" {
		t.Body = call.FromName + ": " + what
	}
	if ringing {
		t.Body += " · " + locale.T("answer on your phone")
	}
	t.Avatar = c.o.Avatar(call.ChatJID)
	return t
}
