-- Preserve the welcome-email idempotency flag in Cloudflare D1.
-- Additive only: existing email preference rows are retained.
ALTER TABLE email_prefs ADD COLUMN welcomed INTEGER NOT NULL DEFAULT 0 CHECK(welcomed IN (0,1));
