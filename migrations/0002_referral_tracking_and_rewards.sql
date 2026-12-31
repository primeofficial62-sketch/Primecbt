-- Referral click attribution and reward accounting for the D1 application database.
CREATE TABLE IF NOT EXISTS referral_clicks (
  id TEXT PRIMARY KEY,
  referral_code_id TEXT NOT NULL REFERENCES referral_codes(id) ON DELETE RESTRICT,
  visitor_hash TEXT NOT NULL,
  first_clicked_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  last_clicked_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  click_count INTEGER NOT NULL DEFAULT 1 CHECK(click_count>0),
  UNIQUE(referral_code_id,visitor_hash)
);
CREATE INDEX IF NOT EXISTS referral_clicks_code_last_idx ON referral_clicks(referral_code_id,last_clicked_at DESC);
CREATE TABLE IF NOT EXISTS referral_rewards (
  id TEXT PRIMARY KEY,
  referral_id TEXT NOT NULL UNIQUE REFERENCES referrals(id) ON DELETE RESTRICT,
  status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','approved','delivered','rejected')),
  reward_type TEXT,
  reward_value INTEGER,
  reward_points INTEGER NOT NULL DEFAULT 0 CHECK(reward_points>=0),
  approved_by_auth_user_id TEXT,
  approved_at TEXT,
  delivered_at TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  metadata_json TEXT NOT NULL DEFAULT '{}' CHECK(json_valid(metadata_json))
);
CREATE INDEX IF NOT EXISTS referral_rewards_status_idx ON referral_rewards(status,created_at);
