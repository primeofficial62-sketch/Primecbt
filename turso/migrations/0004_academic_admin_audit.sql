-- Auditable write history for the Turso academic administration workspace.
CREATE TABLE IF NOT EXISTS academic_admin_audit (
  id TEXT PRIMARY KEY,
  actor_email TEXT NOT NULL,
  record_type TEXT NOT NULL,
  record_id TEXT NOT NULL,
  operation TEXT NOT NULL CHECK (operation IN ('create','update','publish','archive')),
  changes_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_academic_admin_audit_record
  ON academic_admin_audit(record_type,record_id,created_at);
CREATE INDEX IF NOT EXISTS idx_academic_admin_audit_actor
  ON academic_admin_audit(actor_email,created_at);
