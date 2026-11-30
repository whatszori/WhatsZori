-- incoming calls, for the call log. WhatsZori can't answer a call, only see it ring and decline it.
CREATE TABLE calls (
    id         TEXT PRIMARY KEY,
    -- the caller, or the group for a group call
    chat_jid   TEXT NOT NULL,
    from_jid   TEXT NOT NULL,
    -- the caller as the call came in (declining goes back to exactly that address)
    creator    TEXT NOT NULL DEFAULT '',
    video      INTEGER NOT NULL DEFAULT 0,
    group_call INTEGER NOT NULL DEFAULT 0,
    ts         INTEGER NOT NULL,
    ended_ts   INTEGER NOT NULL DEFAULT 0,
    -- ringing, missed, declined, answered, ended
    state      TEXT NOT NULL DEFAULT 'ringing',
    seen       INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX calls_ts ON calls (ts DESC);
