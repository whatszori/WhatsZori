-- when this chat was last read on another of our devices (ms, the read receipt's time). A message
-- older than that was already read there, whichever of the two reaches us first: offline
-- messages and the phone's read receipts can come in either order after a restart.
ALTER TABLE chats ADD COLUMN read_ts INTEGER NOT NULL DEFAULT 0;
