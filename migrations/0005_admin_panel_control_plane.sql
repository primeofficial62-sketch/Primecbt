-- PRIME CBT Admin Panel control-plane foundation for Cloudflare D1.
-- Additive only: no student, payment, entitlement, or existing admin records are deleted.
-- PIN hashes and session-version metadata belong here; the PIN itself is never stored.
-- Supabase Auth remains the identity provider for sub-admin identity verification.

CREATE TABLE IF NOT EXISTS admin_config (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  pin_hash TEXT,
  pin_length INTEGER NOT NULL DEFAULT 4,
  pin_version INTEGER NOT NULL DEFAULT 1,
  failed_attempts INTEGER NOT NULL DEFAULT 0,
  locked_until TEXT,
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE TABLE IF NOT EXISTS admin_settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL DEFAULT 'null' CHECK (json_valid(value)),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE TABLE IF NOT EXISTS admin_subadmins (
  id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  user_id TEXT NOT NULL UNIQUE,
  email TEXT NOT NULL COLLATE NOCASE UNIQUE,
  permissions TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(permissions)),
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','pending','suspended','revoked')),
  pin_hash TEXT,
  pin_set_at TEXT,
  email_verified_at TEXT,
  failed_attempts INTEGER NOT NULL DEFAULT 0,
  locked_until TEXT,
  session_version INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS admin_subadmins_status_created_idx
  ON admin_subadmins(status, created_at DESC);

CREATE TABLE IF NOT EXISTS admin_subadmin_invites (
  id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  user_id TEXT NOT NULL,
  email TEXT NOT NULL COLLATE NOCASE,
  token_hash TEXT NOT NULL UNIQUE,
  permissions TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(permissions)),
  otp_hash TEXT,
  otp_expires_at TEXT,
  otp_sent_at TEXT,
  otp_attempts INTEGER NOT NULL DEFAULT 0,
  verified_at TEXT,
  expires_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now','+7 days')),
  used_at TEXT,
  created_by TEXT NOT NULL DEFAULT 'main-admin',
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS admin_subadmin_invites_user_idx
  ON admin_subadmin_invites(user_id, used_at);
CREATE INDEX IF NOT EXISTS admin_subadmin_invites_expiry_idx
  ON admin_subadmin_invites(expires_at);

CREATE TABLE IF NOT EXISTS admin_subadmin_activity (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  actor_user_id TEXT NOT NULL,
  actor_email TEXT NOT NULL DEFAULT '',
  action TEXT NOT NULL,
  resource TEXT NOT NULL DEFAULT '',
  resource_id TEXT NOT NULL DEFAULT '',
  details TEXT NOT NULL DEFAULT '{}' CHECK (json_valid(details)),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS admin_subadmin_activity_created_idx
  ON admin_subadmin_activity(created_at DESC);
CREATE INDEX IF NOT EXISTS admin_subadmin_activity_actor_idx
  ON admin_subadmin_activity(actor_user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS app_flags (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL DEFAULT 'null' CHECK (json_valid(value)),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE TABLE IF NOT EXISTS premium_unlimited_users (
  user_id TEXT PRIMARY KEY,
  email TEXT NOT NULL DEFAULT '',
  granted_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  granted_by TEXT NOT NULL DEFAULT 'admin'
);
CREATE INDEX IF NOT EXISTS premium_unlimited_users_granted_idx
  ON premium_unlimited_users(granted_at DESC);

CREATE TABLE IF NOT EXISTS premium_subscription_audit (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  actor_email TEXT NOT NULL DEFAULT '',
  actor_role TEXT NOT NULL DEFAULT 'admin',
  action TEXT NOT NULL CHECK (action IN ('assign','extend','revoke')),
  target_user_id TEXT NOT NULL,
  target_email TEXT NOT NULL DEFAULT '',
  previous_state TEXT NOT NULL DEFAULT '{}' CHECK (json_valid(previous_state)),
  new_state TEXT NOT NULL DEFAULT '{}' CHECK (json_valid(new_state)),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS premium_subscription_audit_target_time_idx
  ON premium_subscription_audit(target_user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS premium_subscription_audit_time_idx
  ON premium_subscription_audit(created_at DESC);
