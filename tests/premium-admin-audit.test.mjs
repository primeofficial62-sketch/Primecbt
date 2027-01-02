import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const api = readFileSync(new URL("../api/admin.js", import.meta.url), "utf8");
const admin = readFileSync(new URL("../admin/admin.html", import.meta.url), "utf8");
const migration = readFileSync(new URL("../migrations/0033_admin_section_operational_tables.sql", import.meta.url), "utf8");

test("Premium performance analytics covers subscribers, verified revenue and metered feature usage", () => {
  assert.match(api, /async premium_analytics\(req\)/);
  assert.match(api, /gross_revenue_kobo/);
  assert.match(api, /revenue_complete/);
  assert.match(api, /monthly_revenue/);
  assert.match(api, /revenue_by_package/);
  assert.match(api, /ai_usage_events/);
  assert.match(admin, /Premium performance & analytics/);
  assert.match(admin, /Revenue trend · last 12 months/);
  assert.match(admin, /Most-used Premium features · 30 days/);
});

test("Premium administration audit table is private and records before/after state in D1", () => {
  const adapter = readFileSync(new URL("../api/admin-d1.js", import.meta.url), "utf8");
  assert.match(migration, /CREATE TABLE IF NOT EXISTS premium_admin_audit/);
  assert.match(migration, /previous_state TEXT NOT NULL DEFAULT '\\{\\}' CHECK\\(json_valid\\(previous_state\\)\\)/);
  assert.match(migration, /new_state TEXT NOT NULL DEFAULT '\\{\\}' CHECK\\(json_valid\\(new_state\\)\\)/);
  assert.match(migration, /CREATE INDEX IF NOT EXISTS premium_admin_audit_time_idx/);
  assert.match(adapter, /premium_admin_audit: \\['id','actor_email','actor_role','action','category','target_type','target_id','previous_state','new_state','created_at'\\]/);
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
  assert.match(admin, /Basic practice and mock exams are free with a 10-question session cap/);
});

const priceSyncMigration = readFileSync(new URL("../supabase/migrations/20261227140000_prime_paystack_admin_price_sync.sql", import.meta.url), "utf8");
const paystackInit = readFileSync(new URL("../supabase/functions/paystack-init/index.ts", import.meta.url), "utf8");
const proUi = readFileSync(new URL("../pro-ui.js", import.meta.url), "utf8");

test("Pro and Elite use the agreed catalogue prices and admin edits drive the next Paystack checkout", () => {
  assert.ok(priceSyncMigration.includes('set price_kobo = 150000') && priceSyncMigration.includes("where code = 'pro_1m'"));
  assert.ok(priceSyncMigration.includes('set price_kobo = 350000') && priceSyncMigration.includes("where code = 'premium_3m'"));
  assert.match(admin, /saving a price applies it to new Paystack checkouts immediately/);
  assert.match(admin, /price_kobo: Math\.round\(price \* 100\)/);
  assert.match(api, /data\.price_kobo = Number\(data\.price_kobo\)/);
  assert.match(api, /await write\(data\)/);
  assert.match(paystackInit, /select\("\*"\).*eq\("code", code\).*eq\("active", true\)/);
  assert.match(paystackInit, /amount: pk\.price_kobo/);
  assert.match(paystackInit, /open\.amount_kobo === pk\.price_kobo/);
  assert.match(paystackInit, /p_status: "abandoned"/);
  assert.match(proUi, /loadPopupAccess\(true\)/);
  assert.match(proUi, /load\(!!force\)/);
});


test("Premium test-account approval verifies an exact registered Auth email before writing allowlists", () => {
  const addHandler = api.slice(api.indexOf("async premium_test_account_add"), api.indexOf("async premium_test_account_remove"));
  assert.ok(addHandler.includes("await findAuthUserByEmail(email)"));
  assert.ok(addHandler.includes("including Google OAuth users"));
  assert.ok(addHandler.includes("if (!registeredUser) throw new HttpError(404"));
  assert.ok(addHandler.indexOf("if (!registeredUser)") < addHandler.indexOf("const keys = 'premium_preview_emails'"));
  assert.ok(admin.includes("Checking whether this email is registered on PRIME CBT"));
  assert.ok(admin.includes("Only registered PRIME CBT accounts can be added"));
});


test("Premium plan page supports direct Basic subscriptions to Pro or Elite and paid-tier changes", () => {
  const ui = readFileSync(new URL("../pro-ui.js", import.meta.url), "utf8");
  const checkout = readFileSync(new URL("../supabase/functions/paystack-init/index.ts", import.meta.url), "utf8");
  const planMigration = readFileSync(new URL("../supabase/migrations/20261227133000_prime_premium_adjacent_plan_changes.sql", import.meta.url), "utf8");
  assert.ok(ui.includes('var canStartCheckout = !!st.can_subscribe || (!!st.is_pro && !st.is_unlimited && !st.is_preview);'));
  assert.match(ui, /continueBtn\.textContent = 'Subscribe Now'/);
  assert.doesNotMatch(ui, /Upgrade to Pro first/);
  assert.ok(ui.includes('Basic is the free plan. Select Pro or Elite to subscribe.'));
  assert.match(checkout, /currentCode === "pro_1m" \? \["premium_3m"\]/);
  assert.match(checkout, /currentCode === "premium_3m" \? \["pro_1m"\]/);
  assert.match(checkout, /\["pro_1m", "premium_3m"\]/);
  assert.match(planMigration, /'can_subscribe',\(not unlimited_override\) and not is_preview/);
});
