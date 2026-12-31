-- PRIME CBT Content Studio catalogue on Cloudflare D1.
-- Additive only. Keep departmental course identity separate from canonical question-bank courses.
-- No legacy rows or student progress are copied or deleted by this schema migration.

CREATE TABLE IF NOT EXISTS department_courses (
  id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  institution TEXT NOT NULL,
  institution_key TEXT NOT NULL,
  department TEXT NOT NULL,
  department_key TEXT NOT NULL,
  level TEXT NOT NULL,
  level_key TEXT NOT NULL,
  semester TEXT NOT NULL DEFAULT '',
  course_title TEXT NOT NULL CHECK (length(trim(course_title)) BETWEEN 2 AND 160),
  course_code TEXT NOT NULL CHECK (length(trim(course_code)) BETWEEN 2 AND 40),
  course_code_key TEXT NOT NULL CHECK (course_code_key GLOB '[A-Z0-9]*' AND course_code_key NOT GLOB '*[^A-Z0-9]*'),
  course_id TEXT REFERENCES courses(id) ON DELETE SET NULL,
  created_by TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  UNIQUE (institution_key, department_key, level_key, semester, course_code_key)
);
CREATE INDEX IF NOT EXISTS department_courses_context_idx
  ON department_courses(institution_key, department_key, level_key, semester);
CREATE INDEX IF NOT EXISTS department_courses_course_id_idx
  ON department_courses(course_id);

CREATE TABLE IF NOT EXISTS learning_topics (
  id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  department_course_id TEXT NOT NULL REFERENCES department_courses(id) ON DELETE CASCADE,
  title TEXT NOT NULL CHECK (length(trim(title)) BETWEEN 2 AND 180),
  description TEXT NOT NULL DEFAULT '',
  sort_order INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','published','archived')),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  published_at TEXT
);
CREATE INDEX IF NOT EXISTS learning_topics_course_status_idx
  ON learning_topics(department_course_id,status,sort_order);

CREATE TABLE IF NOT EXISTS learning_lessons (
  id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  topic_id TEXT NOT NULL REFERENCES learning_topics(id) ON DELETE CASCADE,
  title TEXT NOT NULL CHECK (length(trim(title)) BETWEEN 2 AND 180),
  content TEXT NOT NULL DEFAULT '',
  summary TEXT NOT NULL DEFAULT '',
  estimated_minutes INTEGER NOT NULL DEFAULT 5 CHECK (estimated_minutes BETWEEN 1 AND 600),
  sort_order INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','published','archived')),
  version INTEGER NOT NULL DEFAULT 1,
  created_by TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  published_at TEXT
);
CREATE INDEX IF NOT EXISTS learning_lessons_topic_status_idx
  ON learning_lessons(topic_id,status,sort_order);

CREATE TABLE IF NOT EXISTS learning_question_drafts (
  id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  lesson_id TEXT NOT NULL REFERENCES learning_lessons(id) ON DELETE CASCADE,
  department_course_id TEXT NOT NULL REFERENCES department_courses(id) ON DELETE CASCADE,
  course_id TEXT REFERENCES courses(id) ON DELETE SET NULL,
  question TEXT NOT NULL,
  options TEXT NOT NULL CHECK (json_valid(options) AND json_type(options)='array' AND json_array_length(options) BETWEEN 2 AND 6),
  correct_index INTEGER NOT NULL CHECK (correct_index >= 0 AND correct_index < json_array_length(options)),
  explanation TEXT NOT NULL DEFAULT '',
  hint TEXT NOT NULL DEFAULT '',
  difficulty TEXT NOT NULL DEFAULT 'medium' CHECK (difficulty IN ('easy','medium','hard')),
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','approved','rejected')),
  published_question_id TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  reviewed_at TEXT
);
CREATE INDEX IF NOT EXISTS learning_question_drafts_lesson_idx
  ON learning_question_drafts(lesson_id,status);
CREATE INDEX IF NOT EXISTS learning_question_drafts_course_idx
  ON learning_question_drafts(course_id,status);

CREATE TABLE IF NOT EXISTS learning_lesson_progress (
  user_id TEXT NOT NULL,
  lesson_id TEXT NOT NULL REFERENCES learning_lessons(id) ON DELETE CASCADE,
  last_position REAL NOT NULL DEFAULT 0 CHECK (last_position BETWEEN 0 AND 1),
  completed INTEGER NOT NULL DEFAULT 0 CHECK (completed IN (0,1)),
  last_opened_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  completed_at TEXT,
  PRIMARY KEY(user_id,lesson_id)
);
CREATE INDEX IF NOT EXISTS learning_lesson_progress_user_updated_idx
  ON learning_lesson_progress(user_id,updated_at DESC);

CREATE TABLE IF NOT EXISTS learning_bookmarks (
  user_id TEXT NOT NULL,
  lesson_id TEXT NOT NULL REFERENCES learning_lessons(id) ON DELETE CASCADE,
  note TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  PRIMARY KEY(user_id,lesson_id)
);
