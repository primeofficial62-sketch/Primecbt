-- PRIME Connect operational data lives in Cloudflare D1.
-- Supabase Auth remains identity-only; R2 stores attachment bytes.
CREATE TABLE IF NOT EXISTS connect_groups (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  description TEXT,
  course TEXT,
  visibility TEXT NOT NULL DEFAULT 'private' CHECK(visibility IN ('public','private')),
  cover_image_url TEXT,
  owner_id TEXT NOT NULL REFERENCES student_profiles(auth_user_id) ON DELETE RESTRICT,
  is_active INTEGER NOT NULL DEFAULT 1 CHECK(is_active IN (0,1)),
  allow_member_invites INTEGER NOT NULL DEFAULT 1 CHECK(allow_member_invites IN (0,1)),
  send_messages_mode TEXT NOT NULL DEFAULT 'all' CHECK(send_messages_mode IN ('all','admins')),
  attachments_mode TEXT NOT NULL DEFAULT 'all' CHECK(attachments_mode IN ('all','admins','none')),
  polls_mode TEXT NOT NULL DEFAULT 'all' CHECK(polls_mode IN ('all','admins','none')),
  allow_mentions_all INTEGER NOT NULL DEFAULT 1 CHECK(allow_mentions_all IN (0,1)),
  disappearing_seconds INTEGER NOT NULL DEFAULT 0 CHECK(disappearing_seconds>=0),
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS connect_groups_visibility_idx ON connect_groups(is_active,visibility,sort_order,created_at DESC);
CREATE INDEX IF NOT EXISTS connect_groups_owner_idx ON connect_groups(owner_id,is_active);
CREATE TABLE IF NOT EXISTS connect_group_members (
  group_id TEXT NOT NULL REFERENCES connect_groups(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES student_profiles(auth_user_id) ON DELETE RESTRICT,
  role TEXT NOT NULL DEFAULT 'member' CHECK(role IN ('owner','admin','moderator','member')),
  joined_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  muted_until TEXT,
  PRIMARY KEY(group_id,user_id)
);
CREATE INDEX IF NOT EXISTS connect_group_members_user_idx ON connect_group_members(user_id,joined_at DESC);
CREATE TABLE IF NOT EXISTS connect_group_messages (
  id TEXT PRIMARY KEY,
  group_id TEXT NOT NULL REFERENCES connect_groups(id) ON DELETE CASCADE,
  author_id TEXT NOT NULL REFERENCES student_profiles(auth_user_id) ON DELETE RESTRICT,
  body TEXT NOT NULL DEFAULT '',
  attachment_path TEXT,
  reply_to_id TEXT REFERENCES connect_group_messages(id) ON DELETE SET NULL,
  edited_at TEXT,
  deleted_at TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS connect_group_messages_group_idx ON connect_group_messages(group_id,created_at DESC);
CREATE TABLE IF NOT EXISTS connect_group_message_reads (
  message_id TEXT NOT NULL REFERENCES connect_group_messages(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES student_profiles(auth_user_id) ON DELETE RESTRICT,
  read_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  PRIMARY KEY(message_id,user_id)
);
CREATE TABLE IF NOT EXISTS connect_group_message_reactions (
  message_id TEXT NOT NULL REFERENCES connect_group_messages(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES student_profiles(auth_user_id) ON DELETE RESTRICT,
  emoji TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  PRIMARY KEY(message_id,user_id,emoji)
);
CREATE TABLE IF NOT EXISTS connect_dm_conversations (
  id TEXT PRIMARY KEY,
  user_a TEXT NOT NULL REFERENCES student_profiles(auth_user_id) ON DELETE RESTRICT,
  user_b TEXT NOT NULL REFERENCES student_profiles(auth_user_id) ON DELETE RESTRICT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  CHECK(user_a<user_b),
  UNIQUE(user_a,user_b)
);
CREATE TABLE IF NOT EXISTS connect_dm_messages (
  id TEXT PRIMARY KEY,
  conversation_id TEXT NOT NULL REFERENCES connect_dm_conversations(id) ON DELETE CASCADE,
  sender_id TEXT NOT NULL REFERENCES student_profiles(auth_user_id) ON DELETE RESTRICT,
  body TEXT NOT NULL DEFAULT '',
  attachment_path TEXT,
  reply_to_id TEXT REFERENCES connect_dm_messages(id) ON DELETE SET NULL,
  read_at TEXT,
  edited_at TEXT,
  deleted_at TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS connect_dm_messages_conversation_idx ON connect_dm_messages(conversation_id,created_at DESC);
CREATE TABLE IF NOT EXISTS connect_dm_message_reactions (
  message_id TEXT NOT NULL REFERENCES connect_dm_messages(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES student_profiles(auth_user_id) ON DELETE RESTRICT,
  emoji TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  PRIMARY KEY(message_id,user_id,emoji)
);
CREATE TABLE IF NOT EXISTS connect_typing_presence (
  scope_type TEXT NOT NULL CHECK(scope_type IN ('group','dm')),
  scope_id TEXT NOT NULL,
  user_id TEXT NOT NULL REFERENCES student_profiles(auth_user_id) ON DELETE CASCADE,
  expires_at TEXT NOT NULL,
  PRIMARY KEY(scope_type,scope_id,user_id)
);
CREATE INDEX IF NOT EXISTS connect_typing_expiry_idx ON connect_typing_presence(expires_at);
CREATE TABLE IF NOT EXISTS connect_message_reports (
  id TEXT PRIMARY KEY,
  reporter_id TEXT NOT NULL REFERENCES student_profiles(auth_user_id) ON DELETE RESTRICT,
  reported_user_id TEXT NOT NULL REFERENCES student_profiles(auth_user_id) ON DELETE RESTRICT,
  message_id TEXT NOT NULL,
  reason TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'open' CHECK(status IN ('open','reviewing','resolved','dismissed')),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS connect_message_reports_status_idx ON connect_message_reports(status,created_at DESC);
CREATE TABLE IF NOT EXISTS connect_group_invites (
  id TEXT PRIMARY KEY,
  group_id TEXT NOT NULL REFERENCES connect_groups(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,
  created_by TEXT NOT NULL REFERENCES student_profiles(auth_user_id) ON DELETE RESTRICT,
  expires_at TEXT,
  max_uses INTEGER,
  use_count INTEGER NOT NULL DEFAULT 0,
  revoked_at TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS connect_group_invites_group_idx ON connect_group_invites(group_id,revoked_at);
