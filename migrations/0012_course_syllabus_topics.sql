-- PRIME CBT canonical course syllabus topics.
-- Keep syllabus topics distinct from native Content Studio learning_topics and PDF-derived material_topics.
-- Additive schema only; no legacy records are copied or removed here.
CREATE TABLE IF NOT EXISTS course_syllabus_topics (
  id TEXT PRIMARY KEY,
  course_id TEXT NOT NULL REFERENCES courses(id) ON DELETE RESTRICT,
  title TEXT NOT NULL CHECK (length(trim(title)) BETWEEN 1 AND 240),
  description TEXT NOT NULL DEFAULT '',
  sort_order INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'published' CHECK (status IN ('draft','published','archived')),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS course_syllabus_topics_course_status_idx
  ON course_syllabus_topics(course_id,status,sort_order);
CREATE INDEX IF NOT EXISTS course_syllabus_topics_title_idx
  ON course_syllabus_topics(course_id,title);
