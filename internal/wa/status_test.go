package wa_test

import (
	"context"
	"testing"

	"go.mau.fi/whatsmeow/types"

	"github.com/whatszori/WhatsZori/internal/domain"
	"github.com/whatszori/WhatsZori/internal/store/repo"
)

func TestPostTextStatus(t *testing.T) {
	ctx := context.Background()
	e := newEnv(t)
	if _, err := e.s.PostTextStatus(ctx, "  ", 0xff2b5c9c, 0xffffffff, 1); err == nil {
		t.Fatal("an empty status was posted")
	}
	m, err := e.s.PostTextStatus(ctx, "Open till 9 today", 0xff2b5c9c, 0xffffffff, 1)
	if err != nil {
		t.Fatal(err)
	}
	if len(e.cli.sent) != 1 || e.cli.sent[0].to != types.StatusBroadcastJID {
		t.Fatalf("sent to %+v", e.cli.sent)
	}
	ext := e.cli.sent[0].msg.GetExtendedTextMessage()
	if ext.GetText() != "Open till 9 today" || ext.GetBackgroundArgb() != 0xff2b5c9c || ext.GetFont() != 1 {
		t.Fatalf("status message: %+v", ext)
	}
	// ours, under "My status"
	groups, err := (repo.View{Me: me.String()}).Statuses(ctx, e.db, 0)
	if err != nil {
		t.Fatal(err)
	}
	if len(groups) != 1 || !groups[0].Mine || len(groups[0].Items) != 1 || !m.FromMe {
		t.Fatalf("my status: %+v", groups)
	}
	// and nowhere in the chat list
	chats, _ := (repo.View{Me: me.String()}).Chats(ctx, e.db)
	for _, c := range chats {
		if c.JID == repo.StatusChat {
			t.Fatal("status@broadcast showed up as a chat")
		}
	}
	_ = domain.StatusSent
}
