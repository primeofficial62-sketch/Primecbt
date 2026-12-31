-- D1-backed main administrator PIN configuration.
-- Additive and idempotent: an existing credential is never overwritten.
-- The PIN is stored only as a salted scrypt hash; no plaintext PIN is present.
CREATE TABLE IF NOT EXISTS admin_config (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  pin_hash TEXT,
  pin_length INTEGER NOT NULL DEFAULT 4,
  pin_version INTEGER NOT NULL DEFAULT 1,
  failed_attempts INTEGER NOT NULL DEFAULT 0,
  locked_until TEXT,
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

INSERT OR IGNORE INTO admin_config (
  id, pin_hash, pin_length, pin_version, failed_attempts, locked_until
) VALUES (
  1,
  '69650ae094a9f8b3c2b06ac56919c96c:2e38398ac11d6a29112873e67d7dd4c90dc25da1c2c20ec28e99fd45767c08df',
  4,
  1,
  0,
  NULL
);
