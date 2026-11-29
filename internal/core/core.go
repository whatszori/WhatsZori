// Package core wires the WhatsApp side together: both databases, the whatsmeow client, ingest,
// the privacy gate, anti-spam, media and the batching emitter. Services sit on top of it.
package core

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"log/slog"
	"os"
	"path/filepath"
	"sync"
	"sync/atomic"
	"time"

	waStore "go.mau.fi/whatsmeow/store"

	"github.com/whatszori/WhatsZori/internal/antispam"
	"github.com/whatszori/WhatsZori/internal/avatar"
	"github.com/whatszori/WhatsZori/internal/config"
	"github.com/whatszori/WhatsZori/internal/domain"
	"github.com/whatszori/WhatsZori/internal/events"
	"github.com/whatszori/WhatsZori/internal/ingest"
	"github.com/whatszori/WhatsZori/internal/media"
	"github.com/whatszori/WhatsZori/internal/notify"
	"github.com/whatszori/WhatsZori/internal/privacy"
	"github.com/whatszori/WhatsZori/internal/redact"
	"github.com/whatszori/WhatsZori/internal/settings"
	"github.com/whatszori/WhatsZori/internal/store"
	"github.com/whatszori/WhatsZori/internal/store/repo"
	"github.com/whatszori/WhatsZori/internal/wa"
)

// Settings keys Go reads. "app" is the frontend's AppSettings (we only look at "history"),
// "privacy" is ghost mode and belongs to Go.
const (
	KeyApp     = "app"
	KeyPrivacy = "privacy"
)

type Core struct {
	Paths    config.Paths
	DB       *sql.DB
	Session  *wa.Session
	Mgr      *wa.Manager
	In       *ingest.Ingester
	Gate     *privacy.Gate
	Media    *media.Store
	Avatars  *avatar.Store
	Sender   *wa.Sender
	Schedule *wa.Scheduler

	// when the channel list was last fetched (ms)
	channelsSynced atomic.Int64
	JIDs           *wa.JIDs
	Emit           *events.Batcher
	settings       *settings.Store
	privacyKey     string
	hidden         func() bool
	encrypted      bool
	log            *slog.Logger
	cancel         context.CancelFunc

	openFolder func(string) error

	Notify     *notify.Center
	mu         sync.Mutex
	desktop    notify.Desktop
	focused    func() bool
	showWindow func()
}

// OpenFolder shows a folder in the file manager; set by the app.
func (c *Core) OpenFolder(dir string) error {
	if c.openFolder == nil {
		return errors.New("not available")
	}
	return c.openFolder(dir)
}

func (c *Core) SetFolderOpener(fn func(string) error) { c.openFolder = fn }

type Options struct {
	Paths     config.Paths
	Settings  *settings.Store
	Version   string
	NoConnect bool
	Out       events.Emitter
	Log       *slog.Logger
	// where this account keeps ghost mode in settings.json; empty means "privacy"
	PrivacyKey string
	// the databases' key when they're encrypted; nil for plain files
	Key []byte
	// true while WhatsZori is locked: notifications then say only "New message"
	Hidden func() bool
}

func New(ctx context.Context, o Options) (*Core, error) {
	if o.Log == nil {
		o.Log = slog.Default()
	}
	db, err := store.OpenKey(ctx, o.Paths.DataDB(), o.Key)
	if err != nil {
		return nil, err
	}
	sess, err := wa.OpenSession(ctx, o.Paths.SessionDB(), o.Key, o.Version, o.Log)
	if err != nil {
		db.Close()
		return nil, err
	}
	if o.PrivacyKey == "" {
		o.PrivacyKey = KeyPrivacy
	}
	c := &Core{Paths: o.Paths, DB: db, Session: sess, settings: o.Settings, log: o.Log, privacyKey: o.PrivacyKey, hidden: o.Hidden, encrypted: o.Key != nil}
	c.Emit = events.NewBatcher(o.Out, 50*time.Millisecond, 200)

	// an account without its own ghost mode yet starts from the first account's
	var ghost domain.GhostSettings
	if !o.Settings.Decode(o.PrivacyKey, &ghost) && !o.Settings.Decode(KeyPrivacy, &ghost) {
		ghost = domain.DefaultGhost()
	}
	if ghost.GhostChats == nil {
		ghost.GhostChats = []string{}
	}
	c.Gate = privacy.New(ingest.Reads{DB: db}, ghost)

	var mgr *wa.Manager
	client := func() wa.Client {
		if mgr == nil {
			return nil
		}
		return mgr.Client()
	}
	c.JIDs = wa.NewJIDs(func() waStore.LIDStore {
		if cli := client(); cli != nil {
			return cli.LIDs()
		}
		return nil
	})
	c.Media = media.New(o.Paths.Media, db, func() media.Downloader {
		cli, err := c.Mgr.Ready()
		if err != nil {
			return nil
		}
		return cli
	}, o.Log)
	c.Avatars = avatar.New(o.Paths.Avatars, db, func() avatar.Fetcher {
		cli, err := c.Mgr.Ready()
		if err != nil {
			return nil
		}
		return cli
	}, o.Log)
	c.Notify = c.newNotifyCenter()
	c.In = ingest.New(ingest.Options{DB: db, JIDs: c.JIDs, Emit: c.Emit, Policy: c.Policy, Client: client, Media: c.Media, Avatars: c.Avatars, Notify: c.Notify, Log: o.Log})

	mgr = wa.NewManager(wa.Options{
		Factory:   sess.Factory(),
		Emit:      c.Emit,
		NoConnect: o.NoConnect,
		Log:       o.Log,
		Hooks: wa.Hooks{
			Event:       c.In.Handle,
			Connected:   c.onConnected,
			ClientReady: func(_ wa.Client, pt wa.PresenceTransport) { c.Gate.SetTransport(pt) },
		},
	})
	c.Mgr = mgr
	c.Sender = &wa.Sender{
		DB:      db,
		Ready:   mgr.Ready,
		Gate:    c.Gate,
		Limiter: antispam.New(antispam.DefaultLimits()),
		Local:   c.In,
		Media:   c.Media,
		Emit:    c.Emit,
		Log:     o.Log,
	}
	c.Schedule = &wa.Scheduler{S: c.Sender}
	return c, nil
}

func (c *Core) Start(ctx context.Context) error {
	ctx, c.cancel = context.WithCancel(ctx)
	c.Media.Start(ctx, 2)
	if err := c.In.Backfill(ctx); err != nil {
		// a failed fix leaves data as it was; not worth refusing to start over
		c.log.Error("backfill", "error", err)
	}
	go c.Schedule.Run(ctx)
	return c.Mgr.Start(ctx)
}

func (c *Core) Stop() {
	if c.cancel != nil {
		c.cancel()
	}
	c.Mgr.Stop()
	c.currentDesktop().Close()
	c.Emit.Close()
	c.Session.Close()
	c.DB.Close()
}

// Policy is what the user chose under Settings → History.
func (c *Core) Policy() domain.HistoryPolicy {
	var s struct {
		History domain.History `json:"history"`
	}
	c.settings.Decode(KeyApp, &s)
	return s.History.Policy()
}

func (c *Core) SetGhost(ctx context.Context, g domain.GhostSettings) error {
	if err := c.Gate.SetGhost(ctx, g); err != nil {
		c.log.Warn("apply ghost mode", "error", redact.Digits(err.Error()))
	}
	return c.settings.Set(c.privacyKey, c.Gate.Ghost())
}

func (c *Core) View(ctx context.Context) repo.View { return repo.View{Me: c.In.Me(ctx)} }

func (c *Core) onConnected(cli wa.Client) {
	ctx, cancel := context.WithTimeout(context.Background(), 2*time.Minute)
	defer cancel()
	if err := c.Gate.Online(ctx); err != nil {
		c.log.Warn("send presence", "error", redact.Digits(err.Error()))
	}
	if groups, err := cli.GetJoinedGroups(ctx); err == nil {
		if err := c.In.SyncGroups(ctx, groups); err != nil {
			c.log.Error("store groups", "error", err)
		}
	} else {
		c.log.Warn("joined groups", "error", redact.Digits(err.Error()))
	}
	if contacts, err := cli.AllContacts(ctx); err == nil {
		if err := c.In.SyncContacts(ctx, contacts); err != nil {
			c.log.Error("store contacts", "error", err)
		}
	}
	// channels last: one request per channel
	if err := wa.SyncChannels(ctx, cli, c.In, 30, c.channelsLacking); err != nil {
		c.log.Warn("channels", "error", redact.Digits(err.Error()))
	}
	c.channelsSynced.Store(time.Now().UnixMilli())
}

// SyncChannels fetches the channels we follow and their newest posts, at most every few minutes.
func (c *Core) SyncChannels(ctx context.Context) error {
	if time.Since(time.UnixMilli(c.channelsSynced.Load())) < 5*time.Minute {
		return nil
	}
	cli, err := c.Mgr.Ready()
	if err != nil {
		return err
	}
	c.channelsSynced.Store(time.Now().UnixMilli())
	return wa.SyncChannels(ctx, cli, c.In, 30, c.channelsLacking)
}

// RemoveFiles deletes media files that no message points at anymore.
func (c *Core) RemoveFiles(ctx context.Context, files []string) {
	for _, rel := range files {
		if used, err := repo.FileInUse(ctx, c.DB, rel); err == nil && !used {
			c.Media.Remove(rel)
		}
	}
}

// Wipe deletes our messages, chats and downloaded media. The WhatsApp session isn't touched; log
// out first to remove that too.
func (c *Core) Wipe(ctx context.Context) error {
	if err := store.Wipe(ctx, c.DB); err != nil {
		return err
	}
	for _, dir := range []string{c.Paths.Media, c.Paths.Avatars} {
		entries, err := os.ReadDir(dir)
		if err != nil {
			continue
		}
		for _, e := range entries {
			if err := os.RemoveAll(filepath.Join(dir, e.Name())); err != nil {
				return fmt.Errorf("clear %s: %w", filepath.Base(dir), err)
			}
		}
	}
	return nil
}

// Snapshot writes plain copies of both databases into dir (whatszori.db, session.db), for a
// backup; the live ones stay open.
func (c *Core) Snapshot(ctx context.Context, dir string) error {
	if err := store.Snapshot(ctx, c.DB, filepath.Join(dir, "whatszori.db"), c.encrypted); err != nil {
		return fmt.Errorf("copy whatszori.db: %w", err)
	}
	if err := store.Snapshot(ctx, c.Session.DB(), filepath.Join(dir, "session.db"), c.encrypted); err != nil {
		return fmt.Errorf("copy session.db: %w", err)
	}
	return nil
}

func (c *Core) channelsLacking(ctx context.Context) ([]string, error) {
	return repo.ChannelsLackingInfo(ctx, c.DB)
}
