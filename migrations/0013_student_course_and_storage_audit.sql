-- Additional D1 structures for student course selection, PDF-derived topics and storage snapshots.
-- Additive only. No existing student, payment, question, exam or material records are changed.

CREATE TABLE IF NOT EXISTS student_department_courses (
  id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  auth_user_id TEXT NOT NULL REFERENCES student_profiles(auth_user_id) ON DELETE RESTRICT,
  department_course_id TEXT NOT NULL REFERENCES department_courses(id) ON DELETE RESTRICT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  UNIQUE(auth_user_id, department_course_id)
);
CREATE INDEX IF NOT EXISTS student_department_courses_owner_idx ON student_department_courses(auth_user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS student_department_courses_course_idx ON student_department_courses(department_course_id);

CREATE TABLE IF NOT EXISTS material_topics (
  id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  material_id TEXT NOT NULL REFERENCES materials(id) ON DELETE RESTRICT,
  course_id TEXT REFERENCES courses(id) ON DELETE RESTRICT,
  topic_key TEXT NOT NULL,
  title TEXT NOT NULL CHECK (length(trim(title)) BETWEEN 1 AND 240),
  description TEXT NOT NULL DEFAULT '',
  sort_order INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'published' CHECK (status IN ('draft','published','archived')),
  source_type TEXT NOT NULL DEFAULT 'pdf_extraction' CHECK (source_type IN ('pdf_extraction','admin','import')),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  UNIQUE(material_id, topic_key)
);
CREATE INDEX IF NOT EXISTS material_topics_course_status_idx ON material_topics(course_id,status,sort_order);
CREATE INDEX IF NOT EXISTS material_topics_material_idx ON material_topics(material_id,sort_order);

CREATE TABLE IF NOT EXISTS admin_storage_usage_history (
  id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  database_name TEXT NOT NULL,
  measured_bytes INTEGER NOT NULL CHECK (measured_bytes >= 0),
  measurement_source TEXT NOT NULL,
  measured_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  metadata_json TEXT NOT NULL DEFAULT '{}' CHECK (json_valid(metadata_json))
);
CREATE INDEX IF NOT EXISTS admin_storage_usage_history_time_idx ON admin_storage_usage_history(database_name,measured_at DESC);
