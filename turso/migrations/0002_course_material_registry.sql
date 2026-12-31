-- PRIME CBT R2 academic material registry.
-- Metadata only: PDF bytes remain in Cloudflare R2. All imports start unreviewed.
-- Original R2 objects are retained; duplicate objects are linked, never deleted.

CREATE TABLE IF NOT EXISTS course_materials (
  id TEXT PRIMARY KEY,
  course_id TEXT REFERENCES courses(id) ON DELETE RESTRICT,
  title TEXT NOT NULL,
  storage_bucket TEXT NOT NULL DEFAULT 'prime-cbt-pdfs',
  storage_key TEXT NOT NULL UNIQUE,
  content_type TEXT NOT NULL DEFAULT 'application/pdf',
  file_size_bytes INTEGER NOT NULL CHECK (file_size_bytes >= 0),
  source_etag TEXT,
  course_code_candidates_json TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(course_code_candidates_json)),
  status TEXT NOT NULL DEFAULT 'pending_review'
    CHECK (status IN ('pending_review','mapped','duplicate','excluded')),
  duplicate_of_id TEXT REFERENCES course_materials(id) ON DELETE RESTRICT,
  source_system TEXT NOT NULL DEFAULT 'cloudflare_r2',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  CHECK ((status = 'duplicate' AND duplicate_of_id IS NOT NULL) OR status <> 'duplicate')
);

CREATE INDEX IF NOT EXISTS idx_course_materials_course_status
  ON course_materials(course_id,status);
CREATE INDEX IF NOT EXISTS idx_course_materials_etag
  ON course_materials(source_etag);
CREATE INDEX IF NOT EXISTS idx_course_materials_status
  ON course_materials(status,created_at);
