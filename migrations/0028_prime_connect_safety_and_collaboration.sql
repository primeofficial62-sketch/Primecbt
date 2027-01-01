-- Remaining Connect safety and collaboration records, owned by D1.
ALTER TABLE connect_group_messages ADD COLUMN poll_id TEXT;
ALTER TABLE connect_group_messages ADD COLUMN attachment_name TEXT;
ALTER TABLE connect_group_messages ADD COLUMN attachment_type TEXT;
ALTER TABLE connect_group_messages ADD COLUMN attachment_size INTEGER;
ALTER TABLE connect_group_messages ADD COLUMN forwarded_from_id TEXT;
ALTER TABLE connect_dm_messages ADD COLUMN attachment_name TEXT;
ALTER TABLE connect_dm_messages ADD COLUMN attachment_type TEXT;
ALTER TABLE connect_dm_messages ADD COLUMN attachment_size INTEGER;
ALTER TABLE connect_dm_messages ADD COLUMN forwarded_from_id TEXT;
ALTER TABLE connect_message_reports ADD COLUMN group_id TEXT;
ALTER TABLE connect_message_reports ADD COLUMN conversation_kind TEXT NOT NULL DEFAULT 'group' CHECK(conversation_kind IN ('group','dm'));
ALTER TABLE connect_message_reports ADD COLUMN reported_content TEXT NOT NULL DEFAULT '';
ALTER TABLE connect_message_reports ADD COLUMN reviewed_at TEXT;
ALTER TABLE connect_message_reports ADD COLUMN resolution_note TEXT;
CREATE TABLE IF NOT EXISTS connect_user_blocks (
 blocker_id TEXT NOT NULL REFERENCES student_profiles(auth_user_id) ON DELETE RESTRICT,
 blocked_id TEXT NOT NULL REFERENCES student_profiles(auth_user_id) ON DELETE RESTRICT,
 created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
 PRIMARY KEY(blocker_id,blocked_id), CHECK(blocker_id<>blocked_id)
);
CREATE TABLE IF NOT EXISTS connect_message_hidden (
 message_id TEXT NOT NULL,
 user_id TEXT NOT NULL REFERENCES student_profiles(auth_user_id) ON DELETE CASCADE,
 conversation_kind TEXT NOT NULL CHECK(conversation_kind IN ('group','dm')),
 created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
 PRIMARY KEY(message_id,user_id,conversation_kind)
);
CREATE TABLE IF NOT EXISTS connect_message_reactions (
 message_id TEXT NOT NULL REFERENCES connect_dm_messages(id) ON DELETE CASCADE,
 user_id TEXT NOT NULL REFERENCES student_profiles(auth_user_id) ON DELETE RESTRICT,
 emoji TEXT NOT NULL,
 created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
 PRIMARY KEY(message_id,user_id,emoji)
);
CREATE TABLE IF NOT EXISTS connect_group_message_pins (
 group_id TEXT NOT NULL REFERENCES connect_groups(id) ON DELETE CASCADE,
 message_id TEXT NOT NULL REFERENCES connect_group_messages(id) ON DELETE CASCADE,
 pinned_by TEXT NOT NULL REFERENCES student_profiles(auth_user_id) ON DELETE RESTRICT,
 pinned_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
 PRIMARY KEY(group_id,message_id)
);
CREATE TABLE IF NOT EXISTS connect_group_polls (
 id TEXT PRIMARY KEY,
 group_id TEXT NOT NULL REFERENCES connect_groups(id) ON DELETE CASCADE,
 created_by TEXT NOT NULL REFERENCES student_profiles(auth_user_id) ON DELETE RESTRICT,
 question TEXT NOT NULL,
 options_json TEXT NOT NULL CHECK(json_valid(options_json)),
 multiple_allowed INTEGER NOT NULL DEFAULT 0 CHECK(multiple_allowed IN (0,1)),
 anonymous INTEGER NOT NULL DEFAULT 0 CHECK(anonymous IN (0,1)),
 closes_at TEXT,
 created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE TABLE IF NOT EXISTS connect_group_poll_votes (
 poll_id TEXT NOT NULL REFERENCES connect_group_polls(id) ON DELETE CASCADE,
 user_id TEXT NOT NULL REFERENCES student_profiles(auth_user_id) ON DELETE RESTRICT,
 option_index INTEGER NOT NULL CHECK(option_index>=0),
 created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
 PRIMARY KEY(poll_id,user_id,option_index)
);
CREATE TABLE IF NOT EXISTS connect_group_mutes (
 group_id TEXT NOT NULL REFERENCES connect_groups(id) ON DELETE CASCADE,
 user_id TEXT NOT NULL REFERENCES student_profiles(auth_user_id) ON DELETE CASCADE,
 muted_until TEXT,
 created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
 PRIMARY KEY(group_id,user_id)
);
CREATE TABLE IF NOT EXISTS connect_presence_settings (
 user_id TEXT PRIMARY KEY REFERENCES student_profiles(auth_user_id) ON DELETE CASCADE,
 show_online INTEGER NOT NULL DEFAULT 1 CHECK(show_online IN (0,1)),
 updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS connect_group_polls_group_idx ON connect_group_polls(group_id,created_at DESC);
CREATE INDEX IF NOT EXISTS connect_group_poll_votes_poll_idx ON connect_group_poll_votes(poll_id,option_index);
CREATE INDEX IF NOT EXISTS connect_message_hidden_user_idx ON connect_message_hidden(user_id,conversation_kind);
CREATE INDEX IF NOT EXISTS connect_blocks_reverse_idx ON connect_user_blocks(blocked_id,blocker_id);

-- Backfill owner membership for any D1 Connect groups created by the admin adapter.
INSERT INTO connect_group_members(group_id,user_id,role)
SELECT id,owner_id,'owner' FROM connect_groups
WHERE owner_id IS NOT NULL
ON CONFLICT(group_id,user_id) DO NOTHING;
