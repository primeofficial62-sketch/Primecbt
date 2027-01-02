-- Tracks bounded, resumable extraction of draft topics from existing R2 course PDFs.
-- This is operational progress only; extracted topics/subtopics are inserted into Turso as drafts.
CREATE TABLE IF NOT EXISTS academic_topic_extraction_state (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  next_offset INTEGER NOT NULL DEFAULT 0,
  processed_materials INTEGER NOT NULL DEFAULT 0,
  created_topics INTEGER NOT NULL DEFAULT 0,
  created_subtopics INTEGER NOT NULL DEFAULT 0,
  existing_skipped INTEGER NOT NULL DEFAULT 0,
  needs_ocr INTEGER NOT NULL DEFAULT 0,
  failed_count INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','running','completed')),
  last_run_at TEXT,
  completed_at TEXT,
  last_summary_json TEXT NOT NULL DEFAULT '{}',
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
INSERT OR IGNORE INTO academic_topic_extraction_state (id) VALUES (1);
