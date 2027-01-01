-- Auditable topic-to-question-set assignments. No existing mappings are changed.
CREATE TABLE IF NOT EXISTS topic_mapping_audit (
  id TEXT PRIMARY KEY,
  actor_email TEXT NOT NULL DEFAULT '',
  course_id TEXT NOT NULL,
  question_set_id TEXT NOT NULL,
  old_topic_id TEXT,
  new_topic_id TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_topic_mapping_audit_course_created
  ON topic_mapping_audit(course_id, created_at);
