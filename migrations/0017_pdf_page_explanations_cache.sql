-- D1 cache for generated PDF page explanations.
-- Cache entries are derived content, not source PDF binaries; originals remain in R2.
CREATE TABLE IF NOT EXISTS page_explanations (
  material_key TEXT NOT NULL,
  page INTEGER NOT NULL CHECK(page > 0),
  file_url TEXT,
  explanation TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  PRIMARY KEY(material_key,page)
);
CREATE INDEX IF NOT EXISTS page_explanations_updated_idx
  ON page_explanations(updated_at DESC);
