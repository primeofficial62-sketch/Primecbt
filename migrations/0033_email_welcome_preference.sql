-- Preserve the existing welcome-email idempotency flag in D1.
-- Additive only: no user records are copied, rewritten or deleted.
ALTER TABLE email_prefs ADD COLUMN welcomed INTEGER NOT NULL DEFAULT 0 CHECK(welcomed IN (0,1));
