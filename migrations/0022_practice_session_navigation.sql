-- Persist the live examination position for refresh and reconnect recovery.
ALTER TABLE practice_attempt_sessions
  ADD COLUMN current_position INTEGER NOT NULL DEFAULT 0 CHECK(current_position >= 0);
