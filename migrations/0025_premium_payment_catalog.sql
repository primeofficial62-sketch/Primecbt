-- PRIME CBT Premium plan catalogue and payment idempotency.
CREATE UNIQUE INDEX IF NOT EXISTS idx_subscriptions_external_reference_unique
  ON subscriptions(external_reference)
  WHERE external_reference IS NOT NULL AND external_reference <> '';

CREATE UNIQUE INDEX IF NOT EXISTS idx_premium_entitlements_source_unique
  ON premium_entitlements(source_type, source_id, entitlement_key)
  WHERE source_id IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS idx_payment_transactions_one_open_premium_checkout
  ON payment_transactions(auth_user_id, purpose)
  WHERE provider='paystack' AND purpose='premium_subscription' AND status IN ('initiated','pending');

INSERT OR IGNORE INTO app_settings (setting_key, setting_value_json, updated_by)
VALUES (
  'premium_plan_catalog',
  '{"currency":"NGN","plans":[{"code":"basic","name":"Basic","amount_minor":0,"duration_months":0},{"code":"pro","name":"Pro","amount_minor":150000,"duration_months":1},{"code":"elite","name":"Elite","amount_minor":300000,"duration_months":3}]}',
  'system'
);

INSERT OR IGNORE INTO app_settings (setting_key, setting_value_json, updated_by)
VALUES ('premium_payment_mode', '"live"', 'system');

INSERT OR IGNORE INTO app_settings (setting_key, setting_value_json, updated_by)
VALUES ('premium_test_emails', '[]', 'system');
