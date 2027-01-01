-- Secure live Practice/Mock sessions. Question snapshots and answer keys stay server-side.
CREATE TABLE IF NOT EXISTS practice_attempt_sessions (
  id TEXT PRIMARY KEY,
  auth_user_id TEXT NOT NULL REFERENCES student_profiles(auth_user_id) ON DELETE RESTRICT,
  course_id TEXT NOT NULL,
  course_code TEXT,
  exam_mode TEXT NOT NULL CHECK(exam_mode IN ('practice','mock')),
  status TEXT NOT NULL DEFAULT 'in_progress' CHECK(status IN ('in_progress','submitted','expired','abandoned')),
  snapshot_json TEXT NOT NULL CHECK(json_valid(snapshot_json)),
  answers_json TEXT NOT NULL DEFAULT '{}' CHECK(json_valid(answers_json)),
  started_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  submitted_at TEXT,
  result_id TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  UNIQUE(auth_user_id,id)
);
CREATE INDEX IF NOT EXISTS practice_attempt_sessions_owner_idx
 ON practice_attempt_sessions(auth_user_id,status,created_at DESC);
CREATE INDEX IF NOT EXISTS practice_attempt_sessions_expiry_idx
 ON practice_attempt_sessions(status,expires_at);
