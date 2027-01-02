-- Additive Paystack lifecycle support in D1.
-- Supabase is the Auth/Identity authority only; D1 owns payment records,
-- webhook idempotency, refunds, receipts, subscriptions and entitlements.
CREATE TABLE IF NOT EXISTS payment_webhook_events (
  id TEXT PRIMARY KEY,
  provider TEXT NOT NULL DEFAULT 'paystack',
  event_type TEXT NOT NULL,
  provider_reference TEXT,
  payload_hash TEXT NOT NULL,
  signature_verified INTEGER NOT NULL DEFAULT 0 CHECK(signature_verified IN (0,1)),
  status TEXT NOT NULL DEFAULT 'received' CHECK(status IN ('received','processing','processed','ignored','failed')),
  payload_json TEXT NOT NULL DEFAULT '{}' CHECK(json_valid(payload_json)),
  error_message TEXT,
  received_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  processed_at TEXT,
  UNIQUE(provider,payload_hash)
);
CREATE INDEX IF NOT EXISTS payment_webhook_events_reference_idx
  ON payment_webhook_events(provider,provider_reference,received_at DESC);
CREATE INDEX IF NOT EXISTS payment_webhook_events_status_idx
  ON payment_webhook_events(status,received_at);

CREATE TABLE IF NOT EXISTS payment_refunds (
  id TEXT PRIMARY KEY,
  payment_transaction_id TEXT NOT NULL REFERENCES payment_transactions(id) ON DELETE RESTRICT,
  provider_refund_reference TEXT UNIQUE,
  amount_minor INTEGER NOT NULL CHECK(amount_minor>0),
  currency TEXT NOT NULL DEFAULT 'NGN',
  status TEXT NOT NULL CHECK(status IN ('pending','processing','successful','failed','cancelled')),
  reason TEXT,
  requested_by_auth_user_id TEXT REFERENCES student_profiles(auth_user_id) ON DELETE RESTRICT,
  metadata_json TEXT NOT NULL DEFAULT '{}' CHECK(json_valid(metadata_json)),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS payment_refunds_transaction_idx
  ON payment_refunds(payment_transaction_id,created_at DESC);
CREATE INDEX IF NOT EXISTS payment_refunds_status_idx
  ON payment_refunds(status,created_at);

CREATE TABLE IF NOT EXISTS payment_receipt_deliveries (
  id TEXT PRIMARY KEY,
  payment_transaction_id TEXT NOT NULL REFERENCES payment_transactions(id) ON DELETE RESTRICT,
  recipient_email TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','sending','sent','failed')),
  attempts INTEGER NOT NULL DEFAULT 0 CHECK(attempts>=0),
  last_error TEXT,
  sent_at TEXT,
  metadata_json TEXT NOT NULL DEFAULT '{}' CHECK(json_valid(metadata_json)),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  UNIQUE(payment_transaction_id,recipient_email)
);
CREATE INDEX IF NOT EXISTS payment_receipt_deliveries_status_idx
  ON payment_receipt_deliveries(status,created_at);
