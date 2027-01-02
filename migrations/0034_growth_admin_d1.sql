-- PRIME CBT Growth admin controls use D1 operational records.
-- This adds only the missing check-in award and Growth audit tables.
-- Referral and daily check-in source records already live in D1.

CREATE TABLE IF NOT EXISTS daily_checkin_reward_awards (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES student_profiles(auth_user_id) ON DELETE RESTRICT,
  reward_period TEXT NOT NULL,
  reward_title TEXT NOT NULL,
  notes TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','delivered','cancelled')),
  created_by TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  delivered_at TEXT,
  UNIQUE(user_id,reward_period,reward_title)
);
CREATE INDEX IF NOT EXISTS daily_checkin_reward_awards_period_idx ON daily_checkin_reward_awards(reward_period,status,created_at DESC);

CREATE TABLE IF NOT EXISTS growth_admin_audit (
  id TEXT PRIMARY KEY,
  actor_email TEXT NOT NULL DEFAULT '',
  actor_role TEXT NOT NULL DEFAULT 'admin',
  action TEXT NOT NULL,
  target_type TEXT NOT NULL,
  target_id TEXT NOT NULL DEFAULT '',
  previous_state TEXT NOT NULL DEFAULT '{}' CHECK(json_valid(previous_state)),
  new_state TEXT NOT NULL DEFAULT '{}' CHECK(json_valid(new_state)),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS growth_admin_audit_time_idx ON growth_admin_audit(created_at DESC);
CREATE INDEX IF NOT EXISTS growth_admin_audit_target_idx ON growth_admin_audit(target_type,target_id,created_at DESC);
