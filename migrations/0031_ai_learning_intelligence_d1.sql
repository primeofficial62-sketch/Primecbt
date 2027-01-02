-- PRIME Learning Intelligence operational records belong in D1.
-- Academic knowledge remains in Turso; file bytes remain in R2.
CREATE TABLE IF NOT EXISTS ai_learning_profiles (
  user_id TEXT PRIMARY KEY,
  profile TEXT NOT NULL DEFAULT '{}',
  updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS ai_learning_events (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  event_type TEXT NOT NULL,
  course_code TEXT,
  topic TEXT,
  details TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_ai_learning_events_user_created
  ON ai_learning_events(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_ai_learning_events_user_type_created
  ON ai_learning_events(user_id, event_type, created_at DESC);
CREATE TABLE IF NOT EXISTS ai_revision_cards (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  course_code TEXT,
  topic TEXT,
  front TEXT NOT NULL,
  back TEXT NOT NULL,
  due_at TEXT NOT NULL,
  interval_days INTEGER NOT NULL DEFAULT 0,
  ease_factor REAL NOT NULL DEFAULT 2.5,
  repetitions INTEGER NOT NULL DEFAULT 0,
  last_reviewed_at TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_ai_revision_cards_user_due
  ON ai_revision_cards(user_id, due_at ASC);
CREATE TABLE IF NOT EXISTS ai_study_plans (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  title TEXT NOT NULL,
  goal TEXT NOT NULL,
  plan TEXT NOT NULL DEFAULT '[]',
  status TEXT NOT NULL DEFAULT 'active',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_ai_study_plans_user_status_updated
  ON ai_study_plans(user_id, status, updated_at DESC);
