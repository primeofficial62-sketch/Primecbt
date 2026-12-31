-- Application-side registry for R2 course-material objects.
-- Binary files remain in the prime-cbt-pdfs R2 bucket; this table stores metadata only.
CREATE TABLE IF NOT EXISTS material_registry (
  id TEXT PRIMARY KEY,
  course_id TEXT,
  title TEXT NOT NULL,
  storage_bucket TEXT NOT NULL DEFAULT 'prime-cbt-pdfs',
  storage_key TEXT NOT NULL UNIQUE,
  content_type TEXT NOT NULL DEFAULT 'application/pdf',
  size_bytes INTEGER NOT NULL DEFAULT 0 CHECK(size_bytes >= 0),
  source_etag TEXT,
  course_code_candidates_json TEXT NOT NULL DEFAULT '[]' CHECK(json_valid(course_code_candidates_json)),
  status TEXT NOT NULL DEFAULT 'pending_review',
  duplicate_of_id TEXT REFERENCES material_registry(id) ON DELETE RESTRICT,
  source_system TEXT NOT NULL DEFAULT 'cloudflare_r2',
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE INDEX IF NOT EXISTS material_registry_status_updated_idx
  ON material_registry(status, updated_at DESC);
CREATE INDEX IF NOT EXISTS material_registry_course_status_idx
  ON material_registry(course_id, status);
CREATE INDEX IF NOT EXISTS material_registry_duplicate_of_idx
  ON material_registry(duplicate_of_id);
CREATE INDEX IF NOT EXISTS material_registry_etag_idx
  ON material_registry(source_etag);
