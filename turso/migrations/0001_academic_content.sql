-- PRIME CBT Turso academic content database
-- Schema-only migration. Safe to apply repeatedly; does not delete or rewrite existing records.
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS institutions (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  slug TEXT NOT NULL UNIQUE,
  country_code TEXT NOT NULL DEFAULT 'NG',
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','inactive')),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS faculties (
  id TEXT PRIMARY KEY,
  institution_id TEXT NOT NULL REFERENCES institutions(id),
  name TEXT NOT NULL,
  slug TEXT NOT NULL,
  UNIQUE(institution_id, slug)
);

CREATE TABLE IF NOT EXISTS departments (
  id TEXT PRIMARY KEY,
  institution_id TEXT NOT NULL REFERENCES institutions(id),
  faculty_id TEXT REFERENCES faculties(id),
  name TEXT NOT NULL,
  slug TEXT NOT NULL,
  UNIQUE(institution_id, slug)
);

CREATE TABLE IF NOT EXISTS programmes (
  id TEXT PRIMARY KEY,
  institution_id TEXT NOT NULL REFERENCES institutions(id),
  department_id TEXT NOT NULL REFERENCES departments(id),
  name TEXT NOT NULL,
  award TEXT,
  slug TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','inactive')),
  UNIQUE(institution_id, slug)
);

CREATE TABLE IF NOT EXISTS academic_levels (
  id TEXT PRIMARY KEY,
  institution_id TEXT NOT NULL REFERENCES institutions(id),
  level_code TEXT NOT NULL,
  level_name TEXT NOT NULL,
  sort_order INTEGER NOT NULL,
  UNIQUE(institution_id, level_code),
  CHECK (level_code IN ('100','200','300','400','500','600'))
);

CREATE TABLE IF NOT EXISTS courses (
  id TEXT PRIMARY KEY,
  institution_id TEXT NOT NULL REFERENCES institutions(id),
  department_id TEXT REFERENCES departments(id),
  course_code TEXT NOT NULL,
  title TEXT NOT NULL,
  description TEXT,
  credit_units INTEGER CHECK (credit_units IS NULL OR credit_units >= 0),
  semester TEXT,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','inactive','archived')),
  metadata_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(institution_id, course_code)
);

-- A course can be offered to multiple programmes and levels.
CREATE TABLE IF NOT EXISTS course_offerings (
  id TEXT PRIMARY KEY,
  course_id TEXT NOT NULL REFERENCES courses(id),
  programme_id TEXT REFERENCES programmes(id),
  academic_level_id TEXT NOT NULL REFERENCES academic_levels(id),
  academic_session TEXT,
  semester TEXT,
  is_required INTEGER NOT NULL DEFAULT 1 CHECK (is_required IN (0,1)),
  UNIQUE(course_id, programme_id, academic_level_id, academic_session, semester)
);

CREATE TABLE IF NOT EXISTS course_prerequisites (
  course_id TEXT NOT NULL REFERENCES courses(id),
  prerequisite_course_id TEXT NOT NULL REFERENCES courses(id),
  PRIMARY KEY(course_id, prerequisite_course_id),
  CHECK(course_id <> prerequisite_course_id)
);

CREATE TABLE IF NOT EXISTS course_topics (
  id TEXT PRIMARY KEY,
  course_id TEXT NOT NULL REFERENCES courses(id),
  title TEXT NOT NULL,
  description TEXT,
  sort_order INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'published' CHECK (status IN ('draft','published','archived')),
  metadata_json TEXT NOT NULL DEFAULT '{}',
  UNIQUE(course_id, title)
);

CREATE TABLE IF NOT EXISTS topic_subtopics (
  id TEXT PRIMARY KEY,
  topic_id TEXT NOT NULL REFERENCES course_topics(id),
  title TEXT NOT NULL,
  description TEXT,
  sort_order INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'published' CHECK (status IN ('draft','published','archived')),
  UNIQUE(topic_id, title)
);

CREATE TABLE IF NOT EXISTS question_categories (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL UNIQUE,
  slug TEXT NOT NULL UNIQUE,
  description TEXT
);

CREATE TABLE IF NOT EXISTS question_sources (
  id TEXT PRIMARY KEY,
  source_type TEXT NOT NULL CHECK (source_type IN ('past_question','textbook','lecture_note','generated','admin_authored','other')),
  title TEXT NOT NULL,
  institution_id TEXT REFERENCES institutions(id),
  academic_session TEXT,
  examination_year INTEGER,
  publisher TEXT,
  source_reference TEXT,
  source_url TEXT,
  metadata_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS question_sets (
  id TEXT PRIMARY KEY,
  course_id TEXT NOT NULL REFERENCES courses(id),
  topic_id TEXT REFERENCES course_topics(id),
  set_type TEXT NOT NULL CHECK (set_type IN ('practice','past_questions','mock_exam','quiz','revision')),
  title TEXT NOT NULL,
  description TEXT,
  question_count INTEGER NOT NULL DEFAULT 0 CHECK (question_count >= 0),
  duration_minutes INTEGER CHECK (duration_minutes IS NULL OR duration_minutes > 0),
  academic_level_id TEXT REFERENCES academic_levels(id),
  academic_session TEXT,
  status TEXT NOT NULL DEFAULT 'published' CHECK (status IN ('draft','published','archived')),
  metadata_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS questions (
  id TEXT PRIMARY KEY,
  course_id TEXT NOT NULL REFERENCES courses(id),
  topic_id TEXT REFERENCES course_topics(id),
  subtopic_id TEXT REFERENCES topic_subtopics(id),
  category_id TEXT REFERENCES question_categories(id),
  source_id TEXT REFERENCES question_sources(id),
  question_type TEXT NOT NULL DEFAULT 'multiple_choice' CHECK (question_type IN ('multiple_choice','true_false','short_answer','essay')),
  question_text TEXT NOT NULL,
  correct_answer TEXT,
  explanation TEXT,
  difficulty TEXT CHECK (difficulty IS NULL OR difficulty IN ('easy','medium','hard')),
  marks REAL NOT NULL DEFAULT 1 CHECK (marks >= 0),
  status TEXT NOT NULL DEFAULT 'published' CHECK (status IN ('draft','published','archived','review')),
  metadata_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS question_options (
  id TEXT PRIMARY KEY,
  question_id TEXT NOT NULL REFERENCES questions(id) ON DELETE CASCADE,
  option_key TEXT NOT NULL,
  option_text TEXT NOT NULL,
  sort_order INTEGER NOT NULL DEFAULT 0,
  UNIQUE(question_id, option_key)
);

CREATE TABLE IF NOT EXISTS question_set_items (
  question_set_id TEXT NOT NULL REFERENCES question_sets(id) ON DELETE CASCADE,
  question_id TEXT NOT NULL REFERENCES questions(id),
  sort_order INTEGER NOT NULL DEFAULT 0,
  marks REAL,
  PRIMARY KEY(question_set_id, question_id),
  UNIQUE(question_set_id, sort_order)
);

CREATE TABLE IF NOT EXISTS question_category_links (
  question_id TEXT NOT NULL REFERENCES questions(id) ON DELETE CASCADE,
  category_id TEXT NOT NULL REFERENCES question_categories(id),
  PRIMARY KEY(question_id, category_id)
);

CREATE TABLE IF NOT EXISTS content_import_batches (
  id TEXT PRIMARY KEY,
  source_system TEXT NOT NULL,
  source_reference TEXT,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','running','completed','failed','partial')),
  records_seen INTEGER NOT NULL DEFAULT 0,
  records_imported INTEGER NOT NULL DEFAULT 0,
  records_skipped INTEGER NOT NULL DEFAULT 0,
  error_summary TEXT,
  started_at TEXT,
  completed_at TEXT,
  metadata_json TEXT NOT NULL DEFAULT '{}'
);

CREATE TABLE IF NOT EXISTS content_external_ids (
  source_system TEXT NOT NULL,
  source_table TEXT NOT NULL,
  source_id TEXT NOT NULL,
  target_table TEXT NOT NULL,
  target_id TEXT NOT NULL,
  imported_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY(source_system, source_table, source_id),
  UNIQUE(target_table, target_id, source_system)
);

CREATE INDEX IF NOT EXISTS idx_courses_institution_status ON courses(institution_id, status);
CREATE INDEX IF NOT EXISTS idx_courses_department ON courses(department_id);
CREATE INDEX IF NOT EXISTS idx_course_offerings_level ON course_offerings(academic_level_id, programme_id);
CREATE INDEX IF NOT EXISTS idx_topics_course_status_order ON course_topics(course_id, status, sort_order);
CREATE INDEX IF NOT EXISTS idx_subtopics_topic_order ON topic_subtopics(topic_id, sort_order);
CREATE INDEX IF NOT EXISTS idx_questions_course_status ON questions(course_id, status);
CREATE INDEX IF NOT EXISTS idx_questions_topic_status ON questions(topic_id, status);
CREATE INDEX IF NOT EXISTS idx_questions_source ON questions(source_id);
CREATE INDEX IF NOT EXISTS idx_questions_category ON questions(category_id);
CREATE INDEX IF NOT EXISTS idx_question_sets_course_type ON question_sets(course_id, set_type, status);
CREATE INDEX IF NOT EXISTS idx_question_set_items_order ON question_set_items(question_set_id, sort_order);
CREATE INDEX IF NOT EXISTS idx_question_options_question_order ON question_options(question_id, sort_order);
CREATE INDEX IF NOT EXISTS idx_question_sources_type_year ON question_sources(source_type, examination_year);

-- Seed the six supported academic levels for every institution without overwriting existing rows.
INSERT OR IGNORE INTO academic_levels (id, institution_id, level_code, level_name, sort_order)
SELECT lower(hex(randomblob(16))), id, '100', '100 Level', 100 FROM institutions;
INSERT OR IGNORE INTO academic_levels (id, institution_id, level_code, level_name, sort_order)
SELECT lower(hex(randomblob(16))), id, '200', '200 Level', 200 FROM institutions;
INSERT OR IGNORE INTO academic_levels (id, institution_id, level_code, level_name, sort_order)
SELECT lower(hex(randomblob(16))), id, '300', '300 Level', 300 FROM institutions;
INSERT OR IGNORE INTO academic_levels (id, institution_id, level_code, level_name, sort_order)
SELECT lower(hex(randomblob(16))), id, '400', '400 Level', 400 FROM institutions;
INSERT OR IGNORE INTO academic_levels (id, institution_id, level_code, level_name, sort_order)
SELECT lower(hex(randomblob(16))), id, '500', '500 Level', 500 FROM institutions;
INSERT OR IGNORE INTO academic_levels (id, institution_id, level_code, level_name, sort_order)
SELECT lower(hex(randomblob(16))), id, '600', '600 Level', 600 FROM institutions;

INSERT OR IGNORE INTO question_categories(id,name,slug,description) VALUES
('cat-past-question','Past Question','past-question','Questions from previous examinations'),
('cat-practice','Practice','practice','Topic and course practice questions'),
('cat-mock-exam','Mock Examination','mock-examination','Questions assigned to mock examinations'),
('cat-revision','Revision','revision','Revision and study questions');
