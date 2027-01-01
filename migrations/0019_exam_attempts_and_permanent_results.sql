-- Permanent CBT attempt records. Live, mutable state remains in Durable Objects.
-- These rows are committed by the Worker before a Durable Object session is finalised.
CREATE TABLE IF NOT EXISTS permanent_exam_attempts (
  id TEXT PRIMARY KEY,
  auth_user_id TEXT NOT NULL REFERENCES student_profiles(auth_user_id) ON DELETE RESTRICT,
  course_id TEXT NOT NULL,
  course_code TEXT,
  exam_mode TEXT NOT NULL CHECK (exam_mode IN ('practice','mock')),
  status TEXT NOT NULL CHECK (status IN ('submitted','expired','abandoned')),
  started_at TEXT NOT NULL,
  ended_at TEXT NOT NULL,
  duration_seconds INTEGER NOT NULL CHECK (duration_seconds > 0),
  question_count INTEGER NOT NULL CHECK (question_count > 0),
  answered_count INTEGER NOT NULL DEFAULT 0 CHECK (answered_count >= 0),
  correct_count INTEGER NOT NULL DEFAULT 0 CHECK (correct_count >= 0),
  score_percent REAL NOT NULL DEFAULT 0 CHECK (score_percent >= 0 AND score_percent <= 100),
  submission_key TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  UNIQUE(auth_user_id, submission_key)
);
CREATE INDEX IF NOT EXISTS permanent_exam_attempts_owner_history_idx
  ON permanent_exam_attempts(auth_user_id, ended_at DESC);
CREATE INDEX IF NOT EXISTS permanent_exam_attempts_course_history_idx
  ON permanent_exam_attempts(course_id, ended_at DESC);

CREATE TABLE IF NOT EXISTS permanent_exam_attempt_answers (
  id TEXT PRIMARY KEY,
  attempt_id TEXT NOT NULL REFERENCES permanent_exam_attempts(id) ON DELETE RESTRICT,
  question_id TEXT NOT NULL,
  question_position INTEGER NOT NULL CHECK (question_position >= 0),
  selected_answer TEXT,
  correct_answer TEXT,
  is_correct INTEGER NOT NULL DEFAULT 0 CHECK (is_correct IN (0,1)),
  explanation TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  UNIQUE(attempt_id, question_id),
  UNIQUE(attempt_id, question_position)
);
CREATE INDEX IF NOT EXISTS permanent_exam_attempt_answers_attempt_idx
  ON permanent_exam_attempt_answers(attempt_id, question_position);
