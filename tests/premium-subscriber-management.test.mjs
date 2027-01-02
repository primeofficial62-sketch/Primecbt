import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const api = readFileSync(new URL("../api/admin.js", import.meta.url), "utf8");
const admin = readFileSync(new URL("../admin/admin.html", import.meta.url), "utf8");
const migration = readFileSync(new URL("../migrations/0010_admin_panel_control_plane.sql", import.meta.url), "utf8");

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
  assert.ok(migration.includes("previous_state TEXT NOT NULL DEFAULT '{}' CHECK (json_valid(previous_state))"));
  assert.ok(migration.includes("new_state TEXT NOT NULL DEFAULT '{}' CHECK (json_valid(new_state))"));
  assert.match(migration, /CREATE INDEX IF NOT EXISTS premium_subscription_audit_time_idx/);
  assert.match(migration, /CREATE TABLE IF NOT EXISTS premium_subscription_audit/);
});

test("subscriber controls do not alter free unlimited practice or Unlimited overrides", () => {
  assert.match(admin, /Basic practice and mock exams are free with a 10-question session cap/);
  assert.match(api, /premium_unlimited_users/);
  assert.match(api, /nextState = \{ plan:'basic', plan_code:null, status:'revoked', plan_expires_at:null/);
});

test("Phase 6 analytics uses verified payments, subscription records, usage events and audit history", () => {
  assert.match(api, /async premium_analytics/);
  assert.match(api, /status=eq\.success/);
  assert.match(api, /ai_usage_events/);
  assert.match(api, /premium_subscription_audit/);
  assert.match(api, /gross_revenue_kobo/);
  assert.match(api, /revenue_complete/);
  assert.match(admin, /Premium performance & analytics/);
  assert.match(admin, /Revenue trend · last 12 months/);
  assert.match(admin, /Most-used Premium features/);
  assert.match(admin, /Latest subscription audit activity/);
  assert.match(api, /premium_analytics:'pro_view'/);
});
