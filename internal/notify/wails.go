package notify

import (
	"context"
	"errors"
	"runtime"
	"sync"

	"github.com/wailsapp/wails/v3/pkg/services/notifications"

	"github.com/whatszori/WhatsZori/internal/locale"
)

// Wails shows toasts through Wails' notification service: Windows toasts and macOS's
// notification center.
// Windows can't replace or remove a toast once shown, so every batch is a new one; the title
// carries the running count instead.
type Wails struct {
	NS *notifications.NotificationService

	mu sync.Mutex
	fn func(Response)
	// macOS: whether the user allowed notifications; asked once at start
	allowed bool
	// the question is on screen: don't stack a second one or wait for it
	asking bool
}

// ErrNotAllowed: macOS has notifications for WhatsZori turned off.
var ErrNotAllowed = errors.New("notifications are turned off for WhatsZori in System Settings → Notifications")

const (
	messageCategory = "wz-message"
	// a ringing call: just "Decline"
	callCategory = "wz-call"
	// Wails' id for the reply button of a category with a reply field
	wailsReply = "TEXT_REPLY"
)

func NewWails() *Wails {
	w := &Wails{NS: notifications.New()}
	w.NS.OnNotificationResponse(w.handle)
	return w
}

// Start registers the "message" toast layout. The Wails service must already be running (it is
// started by the app as a regular service).
func (w *Wails) Start(context.Context) error {
	if runtime.GOOS == "darwin" {
		// macOS drops notifications, and doesn't list the app in System Settings, until it has
		// asked. The question waits for the user, so it's not done on the caller's goroutine.
		go w.authorize()
	}
	if err := w.NS.RegisterNotificationCategory(notifications.NotificationCategory{
		ID:               messageCategory,
		Actions:          []notifications.NotificationAction{{ID: string(ActionRead), Title: locale.T("Mark as read")}},
		HasReplyField:    true,
		ReplyPlaceholder: "Reply…",
		ReplyButtonTitle: "Send",
	}); err != nil {
		return err
	}
	return w.NS.RegisterNotificationCategory(notifications.NotificationCategory{
		ID:      callCategory,
		Actions: []notifications.NotificationAction{{ID: string(ActionDecline), Title: locale.T("Decline"), Destructive: true}},
	})
}

func (w *Wails) Available() bool { return true }

func (w *Wails) OnResponse(fn func(Response)) {
	w.mu.Lock()
	w.fn = fn
	w.mu.Unlock()
}

// authorize asks macOS for permission; the system shows its question only the first time and
// answers from the saved choice after that.
func (w *Wails) authorize() bool {
	w.mu.Lock()
	if w.asking {
		w.mu.Unlock()
		return false
	}
	w.asking = true
	w.mu.Unlock()
	ok, err := w.NS.RequestNotificationAuthorization()
	ok = ok && err == nil
	w.mu.Lock()
	w.allowed, w.asking = ok, false
	w.mu.Unlock()
	return ok
}

func (w *Wails) Show(t Toast) error {
	if runtime.GOOS == "darwin" {
		w.mu.Lock()
		ok := w.allowed
		w.mu.Unlock()
		// the user may have allowed them in System Settings since
		if !ok && !w.authorize() {
			return ErrNotAllowed
		}
	}
	o := notifications.NotificationOptions{
		ID:    t.ID,
		Title: t.Title,
		Body:  t.Body,
		Data:  map[string]any{"chat": t.Chat, "pk": t.PK},
	}
	if t.Silent {
		o.Sound = &notifications.NotificationSound{Silent: true}
	}
	if t.Avatar != "" {
		o.Attachments = []notifications.NotificationAttachment{{Path: t.Avatar, Type: "appLogoOverride"}}
	}
	if t.Call {
		o.CategoryID = callCategory
		return w.NS.SendNotificationWithActions(o)
	}
	if t.Actions {
		o.CategoryID = messageCategory
		return w.NS.SendNotificationWithActions(o)
	}
	return w.NS.SendNotification(o)
}

func (w *Wails) Withdraw(string) {}

func (w *Wails) Close() {}

func (w *Wails) handle(r notifications.NotificationResult) {
	if r.Error != nil {
		return
	}
	w.mu.Lock()
	fn := w.fn
	w.mu.Unlock()
	if fn == nil {
		return
	}
	str := func(k string) string {
		v, _ := r.Response.UserInfo[k].(string)
		return v
	}
	resp := Response{Chat: str("chat"), PK: str("pk"), Action: ActionOpen}
	switch r.Response.ActionIdentifier {
	case string(ActionRead):
		resp.Action = ActionRead
	case string(ActionDecline):
		resp.Action = ActionDecline
	case wailsReply:
		resp.Action, resp.Text = ActionReply, r.Response.UserText
	}
	fn(resp)
}
