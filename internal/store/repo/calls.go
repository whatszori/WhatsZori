package repo

import (
	"context"
	"database/sql"
	"errors"

	"github.com/whatszori/WhatsZori/internal/domain"
)

const (
	CallRinging  = "ringing"
	CallMissed   = "missed"
	CallDeclined = "declined"
	CallAnswered = "answered"
	CallEnded    = "ended"
)

// a call nobody ended this long after it started rang out (we missed the "terminate")
const callRingMax = 2 * 60 * 1000

type CallRow struct {
	ID      string
	ChatJID string
	FromJID string
	Creator string
	Video   bool
	Group   bool
	TS      int64
	EndedTS int64
	State   string
	Seen    bool
}

// AddCall stores a call that started ringing; a repeat of the same call changes nothing.
// Reports whether it's new.
func AddCall(ctx context.Context, q DBTX, c CallRow) (bool, error) {
	res, err := q.ExecContext(ctx, `INSERT OR IGNORE INTO calls (id, chat_jid, from_jid, creator, video, group_call, ts, state)
		VALUES (?, ?, ?, ?, ?, ?, ?, ?)`, c.ID, c.ChatJID, c.FromJID, c.Creator, b2i(c.Video), b2i(c.Group), c.TS, CallRinging)
	if err != nil {
		return false, err
	}
	n, err := res.RowsAffected()
	return n > 0, err
}

// SetCallState moves a ringing call on. A call already past ringing keeps its state, except that
// "answered" turns into "ended" when it's over. Returns the call as it is now.
func SetCallState(ctx context.Context, q DBTX, id, state string, ts int64) (CallRow, error) {
	_, err := q.ExecContext(ctx, `UPDATE calls SET
			state = CASE
				WHEN state = 'ringing' THEN ?
				WHEN state = 'answered' AND ? IN ('missed', 'ended') THEN 'ended'
				ELSE state END,
			ended_ts = CASE WHEN ended_ts = 0 AND ? <> 'answered' THEN ? ELSE ended_ts END,
			-- declining or answering on another device isn't something to catch up on
			seen = CASE WHEN ? IN ('declined', 'answered') THEN 1 ELSE seen END
		WHERE id = ?`, state, state, state, ts, state, id)
	if err != nil {
		return CallRow{}, err
	}
	return GetCall(ctx, q, id)
}

const callCols = `id, chat_jid, from_jid, creator, video, group_call, ts, ended_ts, state, seen`

func scanCall(r interface{ Scan(...any) error }) (CallRow, error) {
	var c CallRow
	var video, group, seen int
	err := r.Scan(&c.ID, &c.ChatJID, &c.FromJID, &c.Creator, &video, &group, &c.TS, &c.EndedTS, &c.State, &seen)
	c.Video, c.Group, c.Seen = video != 0, group != 0, seen != 0
	return c, err
}

func GetCall(ctx context.Context, q DBTX, id string) (CallRow, error) {
	c, err := scanCall(q.QueryRowContext(ctx, `SELECT `+callCols+` FROM calls WHERE id = ?`, id))
	if errors.Is(err, sql.ErrNoRows) {
		return c, ErrNotFound
	}
	return c, err
}

// RingOut marks calls still "ringing" long after they started as missed (WhatsZori was closed
// or the end never arrived).
func RingOut(ctx context.Context, q DBTX, now int64) error {
	_, err := q.ExecContext(ctx, `UPDATE calls SET state = 'missed', ended_ts = ts WHERE state = 'ringing' AND ts < ?`, now-callRingMax)
	return err
}

// Calls lists the newest calls first.
func Calls(ctx context.Context, q DBTX, limit int) ([]CallRow, error) {
	rows, err := q.QueryContext(ctx, `SELECT `+callCols+` FROM calls ORDER BY ts DESC LIMIT ?`, limit)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var out []CallRow
	for rows.Next() {
		c, err := scanCall(rows)
		if err != nil {
			return nil, err
		}
		out = append(out, c)
	}
	return out, rows.Err()
}

// CallsSeen marks every missed call as seen (the call log was opened).
func CallsSeen(ctx context.Context, q DBTX) error {
	_, err := q.ExecContext(ctx, `UPDATE calls SET seen = 1 WHERE seen = 0`)
	return err
}

// MissedUnseen is how many missed calls nobody looked at yet.
func MissedUnseen(ctx context.Context, q DBTX) (int, error) {
	var n int
	err := q.QueryRowContext(ctx, `SELECT COUNT(*) FROM calls WHERE seen = 0 AND state = 'missed'`).Scan(&n)
	return n, err
}

func ClearCalls(ctx context.Context, q DBTX) error {
	_, err := q.ExecContext(ctx, `DELETE FROM calls`)
	return err
}

// Calls turns rows into DTOs with names.
func (v View) Calls(ctx context.Context, q DBTX, rows []CallRow) ([]domain.Call, error) {
	var jids []string
	for _, r := range rows {
		jids = append(jids, r.ChatJID, r.FromJID)
	}
	contacts, err := ContactsFor(ctx, q, jids)
	if err != nil {
		return nil, err
	}
	out := make([]domain.Call, 0, len(rows))
	for _, r := range rows {
		c := domain.Call{ID: r.ID, ChatJID: r.ChatJID, FromJID: r.FromJID, Video: r.Video, Group: r.Group,
			At: r.TS, EndedAt: r.EndedTS, State: r.State, Seen: r.Seen}
		c.FromName = v.Name(contacts[r.FromJID], r.FromJID)
		c.ChatName = c.FromName
		if r.Group {
			c.ChatName = FallbackName(r.ChatJID)
			if g, err := GetChat(ctx, q, r.ChatJID); err == nil && g.Name != "" {
				c.ChatName = g.Name
			}
		}
		out = append(out, c)
	}
	return out, nil
}

func (v View) Call(ctx context.Context, q DBTX, r CallRow) (domain.Call, error) {
	cs, err := v.Calls(ctx, q, []CallRow{r})
	if err != nil || len(cs) == 0 {
		return domain.Call{}, err
	}
	return cs[0], nil
}
