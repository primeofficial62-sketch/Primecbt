-- Add student ownership and lifecycle timestamps to D1 support tickets.
-- Additive only; existing tickets remain intact.
ALTER TABLE support_tickets ADD COLUMN user_id TEXT;
ALTER TABLE support_tickets ADD COLUMN updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'));
ALTER TABLE support_tickets ADD COLUMN resolved_at TEXT;
CREATE INDEX IF NOT EXISTS support_tickets_user_created_idx ON support_tickets(user_id,created_at DESC);
