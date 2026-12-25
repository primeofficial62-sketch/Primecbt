import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const api = readFileSync(new URL("../api/admin.js", import.meta.url), "utf8");
const admin = readFileSync(new URL("../admin/admin.html", import.meta.url), "utf8");
const migration = readFileSync(new URL("../supabase/migrations/20261225020000_prime_premium_subscriber_management.sql", import.meta.url), "utf8");

test("subscriber directory merges profile identity with auth email and subscription/payment state", () => {
  assert.match(api, /async premium_subscribers_list/);
  assert.match(api, /auth\/v1\/admin\/users/);
  assert.match(api, /payment_count/);
  assert.match(api, /latest_payment/);
  assert.match(admin, /Subscriber and subscription management/);
  assert.match(admin, /premiumSubscriberSearch/);
  assert.match(admin, /premiumSubscriberStatus/);
});

test("subscription operations are validated and preserve the verified payment ledger", () => {
  assert.match(api, /async premium_subscription_update/);
  assert.match(api, /\['assign','extend','revoke'\]/);
  assert.match(api, /Only an existing Pro or Elite subscription can be extended/);
  assert.match(api, /Choose the existing Pro \(1 month\) or Elite \(3 months\) package/);
  assert.match(api, /premium_subscription_audit/);
  assert.doesNotMatch(api, /pro_payments\?[^\n]*method: 'PATCH'/);
});

test("subscriber audit records before and after states and is private", () => {
  assert.match(migration, /previous_state jsonb/);
  assert.match(migration, /new_state jsonb/);
  assert.match(migration, /enable row level security/);
  assert.match(migration, /revoke all on public\.premium_subscription_audit from anon, authenticated/);
});

test("subscriber controls do not alter free unlimited practice or Unlimited overrides", () => {
  assert.match(admin, /Ordinary practice remains free and unlimited/);
  assert.match(api, /premium_unlimited_users/);
  assert.match(api, /next = \{ plan: 'basic', plan_code: null, plan_expires_at: null/);
});
