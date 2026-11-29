-- voice notes turned into text on this computer (whisper.cpp), kept so it's done once
CREATE TABLE transcripts (
    message_pk INTEGER PRIMARY KEY REFERENCES messages(pk) ON DELETE CASCADE,
    text       TEXT NOT NULL,
    lang       TEXT NOT NULL DEFAULT '',
    created_at INTEGER NOT NULL
);
