import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');
const entitlementMigration = read('../supabase/migrations/20261224181854_prime_unlimited_override_consistency.sql');
const paymentInit = read('../supabase/functions/paystack-init/index.ts');
const paymentLockdown = read('../supabase/migrations/20261223110000_prime_premium_payment_rpc_lockdown.sql');
const eliteTerm = read('../supabase/migrations/20261203180000_elite_personal_three_month_term.sql');
const adminApi = read('../api/admin.js');
const premiumUi = read('../pro-ui.js');

test('Explicit Unlimited grants retain entitlement when the Premium launch switch is OFF', () => {
  assert.match(entitlementMigration, /has_access := unlimited_access\s+or \(launch_mode in \('test', 'live'\) and \(preview_allowed or paid_access\)\)/);
  assert.match(entitlementMigration, /if unlimited_access or preview_allowed then\s+tier := 'elite'/);
  assert.match(entitlementMigration, /coalesce\(\(global_flags ->> feature_key\)::boolean, false\)/);
  assert.match(entitlementMigration, /coalesce\(\(plan_features -> tier ->> feature_key\)::boolean, false\)/);
});

test('Unlimited access remains a per-user administrator grant, not a client-editable profile flag', () => {
  const grant = adminApi.slice(adminApi.indexOf('async premium_unlimited_grant'), adminApi.indexOf('async premium_unlimited_revoke'));
  const revoke = adminApi.slice(adminApi.indexOf('async premium_unlimited_revoke'), adminApi.indexOf('async premium_set'));
  assert.match(grant, /await requireAuth\(req\)/);
  assert.match(grant, /findAuthUserByEmail\(email\)/);
  assert.match(grant, /listD1StudentProfilesByIds\(\[user\.id\]\)/);
  assert.doesNotMatch(grant, /rest\\/v1\\/profiles/);
  assert.match(grant, /premium_unlimited_users\?on_conflict=user_id/);
  assert.match(revoke, /await requireAuth\(req\)/);
  assert.match(revoke, /DELETE/);
});

test('Payment initiation derives price from the active server-side package and requires authenticated eligibility', () => {
  assert.match(paymentInit, /userClient\.auth\.getUser\(\)/);
  assert.match(paymentInit, /userClient\.rpc\("pro_status"\)/);
  assert.ok(paymentInit.includes('const canChangePlan = !!st?.can_subscribe || (!!st?.is_pro && !st?.is_unlimited && !st?.is_preview);'));
  assert.match(paymentInit, /admin\.from\("pro_packages"\).*eq\("active", true\)/s);
  assert.match(paymentInit, /amount: pk\.price_kobo/);
  assert.match(paymentInit, /PAYSTACK_SECRET_KEY/);
  assert.match(paymentInit, /rate_limited/);
});

test('Payment lifecycle RPCs cannot be finalized or mutated by browser users', () => {
  assert.match(paymentLockdown, /revoke all on function public\.finalize_pro_payment[\s\S]*?from public, anon, authenticated/);
  assert.match(paymentLockdown, /grant execute on function public\.finalize_pro_payment[\s\S]*?to service_role/);
  assert.match(paymentLockdown, /grant execute on function public\.mark_pro_payment[\s\S]*?to service_role/);
  assert.match(paymentLockdown, /grant execute on function public\.record_pro_refund[\s\S]*?to service_role/);
});

test('Elite duration is three months and paid activation calculates expiry from successful payment', () => {
  assert.match(eliteTerm, /set months=3[\s\S]*?where code='premium_3m'/);
  assert.match(eliteTerm, /paid_at\)\+interval '3 months'/);
  assert.ok(eliteTerm.includes("pp.status='success'"));
});

test('Manage Your Plan preserves Basic, Pro and Elite selection and prevents repurchasing the active plan', () => {
  assert.match(premiumUi, /data-index="0" aria-pressed="true">Basic/);
  assert.match(premiumUi, /data-index="1" aria-pressed="false">Pro/);
  assert.match(premiumUi, /data-index="2" aria-pressed="false">Elite/);
  assert.match(premiumUi, /if \(isCurrent\) \{[\s\S]*?continueBtn\.disabled = true/);
  assert.match(premiumUi, /currentId === 'unlimited'[\s\S]*?continueBtn\.disabled = true/);
});


test('Premium and Unlimited admin actions require their dedicated sub-admin permissions', () => {
  const authorization = adminApi.slice(adminApi.indexOf('async function authorizeSubadmin'), adminApi.indexOf('/* ---------- helpers ---------- */'));
  assert.match(authorization, /premium_get:'pro_view'/);
  assert.match(authorization, /premium_set:'pro_manage'/);
  assert.match(authorization, /premium_unlimited_list:'pro_view'/);
  assert.match(authorization, /premium_unlimited_grant:'pro_unlimited_grant'/);
  assert.match(authorization, /premium_unlimited_revoke:'pro_unlimited_grant'/);
});

test('Paystack test and live credentials are selected only from the server-side premium mode', () => {
  const paymentVerify = read('../supabase/functions/paystack-verify/index.ts');
  const webhook = read('../supabase/functions/paystack-webhook/index.ts');
  assert.match(paymentInit, /PAYSTACK_TEST_SECRET_KEY/);
  assert.ok(paymentInit.includes('paymentMode === "test" ? Deno.env.get("PAYSTACK_TEST_SECRET_KEY")'));
  assert.ok(paymentInit.includes('paymentMode === "live" ? Deno.env.get("PAYSTACK_SECRET_KEY")'));
  assert.match(paymentInit, /gateway_environment: paymentMode/);
  assert.ok(paymentVerify.includes('pay.raw?.gateway_environment === "test"'));
  assert.match(paymentVerify, /PAYSTACK_TEST_SECRET_KEY/);
  assert.match(webhook, /PAYSTACK_TEST_SECRET_KEY/);
  assert.match(webhook, /PAYSTACK_TEST_WEBHOOK_SECRET/);
  assert.ok(webhook.includes('paymentMode === "test" ? Deno.env.get("PAYSTACK_TEST_SECRET_KEY")'));
});
