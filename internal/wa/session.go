package wa

import (
	"context"
	"database/sql"
	"fmt"
	"log/slog"
	"runtime"

	"go.mau.fi/whatsmeow"
	"go.mau.fi/whatsmeow/proto/waCompanionReg"
	waStore "go.mau.fi/whatsmeow/store"
	"go.mau.fi/whatsmeow/store/sqlstore"

	"github.com/whatszori/WhatsZori/internal/store"
)

// Session is whatsmeow's own sqlstore in session.db: keys, device identity, LID mappings and
// app state. Our migrations never touch it.
type Session struct {
	db        *sql.DB
	container *sqlstore.Container
	log       *slog.Logger
}

// OpenSession opens session.db; key encrypts it (nil: a plain file).
func OpenSession(ctx context.Context, path string, key []byte, version string, log *slog.Logger) (*Session, error) {
	db, err := store.SQL(ctx, path, key)
	if err != nil {
		return nil, err
	}
	c := sqlstore.NewWithDB(db, "sqlite", NewLogger(log).Sub("store"))
	if err := c.Upgrade(ctx); err != nil {
		db.Close()
		return nil, fmt.Errorf("upgrade session.db: %w", err)
	}

	// Linked devices on the phone shows the system's name, like any desktop client, rather than
	// the app's: a list of "WhatsZori" devices would single its users out. Set at linking, so
	// devices linked before keep their old name until linked again.
	waStore.SetOSInfo(osName(), [3]uint32{0, 1, 0})
	waStore.DeviceProps.PlatformType = waCompanionReg.DeviceProps_DESKTOP.Enum()

	return &Session{db: db, container: c, log: log}, nil
}

// osName is what the phone lists this computer as.
func osName() string {
	switch runtime.GOOS {
	case "darwin":
		return "Mac OS"
	case "windows":
		return "Windows"
	default:
		return "Linux"
	}
}

func (s *Session) Close() error { return s.db.Close() }

// DB is session.db itself (for backups).
func (s *Session) DB() *sql.DB { return s.db }

// Factory returns the stored device's client, or a fresh device's when nobody is logged in.
func (s *Session) Factory() Factory {
	return func(ctx context.Context) (Client, PresenceTransport, error) {
		dev, err := s.container.GetFirstDevice(ctx)
		if err != nil {
			return nil, nil, err
		}
		cli := whatsmeow.NewClient(dev, NewLogger(s.log))
		// we write to SQLite inside the event handler; with this, whatsmeow only acks once the
		// handler returned, so a crash mid-write means the server sends the message again
		cli.SynchronousAck = true
		cli.EnableAutoReconnect = true
		cli.InitialAutoReconnect = true
		m := &Meow{Cli: cli}
		return m, m, nil
	}
}
