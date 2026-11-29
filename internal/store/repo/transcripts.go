package repo

import (
	"context"
	"database/sql"
	"errors"
)

func SetTranscript(ctx context.Context, q DBTX, pk int64, text, lang string, at int64) error {
	_, err := q.ExecContext(ctx, `INSERT INTO transcripts (message_pk, text, lang, created_at) VALUES (?, ?, ?, ?)
		ON CONFLICT (message_pk) DO UPDATE SET text = excluded.text, lang = excluded.lang, created_at = excluded.created_at`, pk, text, lang, at)
	return err
}

// Transcript is a voice note's text, "" if it wasn't transcribed.
func Transcript(ctx context.Context, q DBTX, pk int64) (string, error) {
	var t string
	err := q.QueryRowContext(ctx, `SELECT text FROM transcripts WHERE message_pk = ?`, pk).Scan(&t)
	if errors.Is(err, sql.ErrNoRows) {
		return "", nil
	}
	return t, err
}

// TranscriptsFor returns the transcripts of those messages that have one.
func TranscriptsFor(ctx context.Context, q DBTX, pks []int64) (map[int64]string, error) {
	out := map[int64]string{}
	if len(pks) == 0 {
		return out, nil
	}
	rows, err := q.QueryContext(ctx, `SELECT message_pk, text FROM transcripts WHERE message_pk IN (`+placeholders(len(pks))+`)`, anys(pks)...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	for rows.Next() {
		var pk int64
		var t string
		if err := rows.Scan(&pk, &t); err != nil {
			return nil, err
		}
		out[pk] = t
	}
	return out, rows.Err()
}
