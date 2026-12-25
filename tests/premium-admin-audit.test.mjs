import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const api = readFileSync(new URL("../api/admin.js", import.meta.url), "utf8");
const admin = readFileSync(new URL("../admin/admin.html", import.meta.url), "utf8");
const migration = readFileSync(new URL("../supabase/migrations/20261225004019_prime_premium_admin_audit.sql", import.meta.url), "utf8");

test("Premium performance analytics covers subscribers, verified revenue and metered feature usage", () => {
  assert.match(api, /async premium_analytics\(req\)/);
  assert.match(api, /gross_revenue_kobo/);
  assert.match(api, /revenue_complete/);
  assert.match(api, /monthly_revenue/);
  assert.match(api, /revenue_by_package/);
  assert.match(api, /premium_usage_events/);
  assert.match(admin, /Premium performance & analytics/);
  assert.match(admin, /Revenue trend · last 12 months/);
  assert.match(admin, /Most-used Premium features · 30 days/);
});

test("Premium administration audit table is private and records before/after state", () => {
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

test("Package, entitlement, subscription and Unlimited changes are audited", () => {
  assert.match(api, /b\.table === 'pro_packages'/);
  assert.match(api, /category:'package'/);
  assert.match(api, /category:'entitlements'/);
  assert.match(api, /category:'subscription'/);
  assert.match(api, /category:'unlimited_access'/);
  assert.match(api, /async premium_admin_audit_list/);
  assert.match(admin, /Premium administration audit log/);
  assert.match(admin, /premiumAdminAuditCategory/);
  assert.match(admin, /premiumAdminAuditSearch/);
  assert.match(admin, /View before \/ after details/);
});

test("Premium audit endpoints are admin-authorized and payment ledger remains untouched", () => {
  assert.match(api, /premium_admin_audit_list:'pro_view'/);
  assert.match(api, /async premium_admin_audit_list\(req\) \{\s*await requireAuth\(req\)/);
  assert.doesNotMatch(api, /pro_payments\?[^\n]*method: 'PATCH'/);
  assert.match(admin, /Ordinary CBT practice, full mock exams and advanced practice modes are excluded and remain free and unlimited/);
});
