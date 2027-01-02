-- AI chat attachment metadata belongs to D1; binary objects remain in R2.
CREATE TABLE IF NOT EXISTS ai_message_attachments (
  id TEXT PRIMARY KEY,
  message_id TEXT NOT NULL,
  conversation_id TEXT NOT NULL,
  user_id TEXT NOT NULL REFERENCES student_profiles(auth_user_id) ON DELETE CASCADE,
  file_name TEXT NOT NULL,
  mime_type TEXT NOT NULL,
  size_bytes INTEGER NOT NULL CHECK(size_bytes > 0 AND size_bytes <= 12582912),
  storage_path TEXT NOT NULL UNIQUE,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS ai_message_attachments_owner_conversation_idx
  ON ai_message_attachments(user_id, conversation_id, created_at);
CREATE INDEX IF NOT EXISTS ai_message_attachments_owner_message_idx
  ON ai_message_attachments(user_id, message_id);
