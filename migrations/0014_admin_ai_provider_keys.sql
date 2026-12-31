-- PRIME CBT AI provider key pool on Cloudflare D1.
-- Secrets remain server-side and are never returned unmasked by the Admin API list action.
-- Additive migration: no existing provider configuration is modified or deleted.
CREATE TABLE IF NOT EXISTS api_keys (
  id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  label TEXT NOT NULL,
  key TEXT NOT NULL,
  provider TEXT NOT NULL CHECK (provider IN ('gemini','nvidia','xkiro','groq','openai','openrouter','sambanova','cohere','cloudflare')),
  priority INTEGER NOT NULL DEFAULT 100 CHECK (priority >= 0),
  enabled INTEGER NOT NULL DEFAULT 1 CHECK (enabled IN (0,1)),
  uses INTEGER NOT NULL DEFAULT 0 CHECK (uses >= 0),
  exhausted_until TEXT,
  last_error TEXT,
  last_used TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  UNIQUE(provider,key)
);
CREATE INDEX IF NOT EXISTS api_keys_provider_enabled_priority_idx
  ON api_keys(provider,enabled,priority,uses,created_at);
CREATE INDEX IF NOT EXISTS api_keys_provider_cooldown_idx
  ON api_keys(provider,enabled,exhausted_until,last_used);
