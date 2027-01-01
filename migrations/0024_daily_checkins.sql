-- Daily check-ins are application activity and belong in Cloudflare D1.
CREATE TABLE IF NOT EXISTS daily_checkins (
  id TEXT PRIMARY KEY,
  auth_user_id TEXT NOT NULL,
  checkin_date TEXT NOT NULL,
  points_awarded INTEGER NOT NULL DEFAULT 10 CHECK (points_awarded >= 0),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  UNIQUE (auth_user_id, checkin_date)
);

CREATE INDEX IF NOT EXISTS idx_daily_checkins_user_date
  ON daily_checkins (auth_user_id, checkin_date DESC);
