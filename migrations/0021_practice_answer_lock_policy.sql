-- Record whether a session uses answer-after-selection locking.
ALTER TABLE practice_attempt_sessions
  ADD COLUMN lock_answers INTEGER NOT NULL DEFAULT 0 CHECK(lock_answers IN (0,1));
