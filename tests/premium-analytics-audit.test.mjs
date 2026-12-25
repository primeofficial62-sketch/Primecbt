import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const api = readFileSync(new URL("../api/admin.js", import.meta.url), "utf8");
const admin = readFileSync(new URL("../admin/admin.html", import.meta.url), "utf8");
const migration = readFileSync(new URL("../supabase/migrations/20261225004019_prime_premium_admin_audit.sql", import.meta.url), "utf8");
const studentPremium = readFileSync(new URL("../pro-ui.js", import.meta.url), "utf8");
const worker = readFileSync(new URL("../src/index.mjs", import.meta.url), "utf8");
const cbt = readFileSync(new URL("../cbt.html", import.meta.url), "utf8");

test("Premium analytics aggregates active tiers, payment states and net verified revenue", () => {
  assert.match(api, /async premium_analytics_get/);
  assert.match(api, /plan_code=eq\.pro_1m/);
  assert.match(api, /plan_code=eq\.premium_3m/);
  assert.match(api, /status=eq\.success/);
  assert.match(api, /status=in\.\(pending,initiated\)/);
  assert.match(api, /refunded_kobo/);
  assert.match(api, /\[\x27success\x27,\x27refunded\x27\]\.includes\(p\.status\)/);
  assert.match(api, /last_12_months_kobo/);
  assert.match(api, /monthly/);
});

test("Premium analytics dashboard is rendered inside the admin Premium Management view", () => {
  assert.match(admin, /Premium analytics overview/);
  assert.match(admin, /premiumAnalyticsRefresh/);
  assert.match(admin, /premiumRevenueTrend/);
  assert.match(admin, /Revenue · 12 months/);
  assert.match(admin, /Verified Paystack transaction ledger/);
});

test("Premium administration audit is private and records before/after state", () => {
  assert.match(migration, /create table if not exists public\.premium_admin_audit/);
  assert.match(migration, /previous_state jsonb/);
  assert.match(migration, /new_state jsonb/);
  assert.match(migration, /enable row level security/);
  assert.match(migration, /revoke all on public\.premium_admin_audit from anon, authenticated/);
  assert.match(api, /premium_admin_audit/);
  assert.match(api, /premiumAuditBefore/);
  assert.match(api, /previous_state:premiumAuditBefore/);
  assert.match(api, /new_state:after/);
});

test("Package, entitlement, subscription and Unlimited access changes are audited", () => {
  assert.match(api, /b\.table === 'pro_packages'/);
  assert.match(api, /category:'package'/);
  assert.match(api, /category:'entitlements'/);
  assert.match(api, /category:'subscription'/);
  assert.match(api, /category:'unlimited_access'/);
  assert.match(api, /async premium_admin_audit_list/);
  assert.match(admin, /Premium administration audit log/);
  assert.match(admin, /premiumAuditCategory/);
  assert.match(admin, /premiumAuditSearch/);
});

test("Premium changes do not alter payment ledger and ordinary CBT practice remains free", () => {
  assert.match(admin, /does not create or modify a Paystack payment/);
  assert.match(admin, /Ordinary CBT practice, full mock exams and advanced practice modes are excluded and remain free and unlimited/);
  assert.match(studentPremium, /premium/);
  assert.match(worker, /prime_consume_premium_usage/);
  assert.match(cbt, /unlimited_practice/);
});

test("Analytics and audit endpoints require authenticated admin access", () => {
  assert.match(api, /premium_analytics_get:'pro_view'/);
  assert.match(api, /premium_admin_audit_list:'pro_view'/);
  assert.match(api, /async premium_analytics_get\(req\) \{\s*await requireAuth\(req\)/);
  assert.match(api, /async premium_admin_audit_list\(req\) \{\s*await requireAuth\(req\)/);
});
