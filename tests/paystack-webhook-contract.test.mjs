import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const webhook = await readFile(new URL('../supabase/functions/paystack-webhook/index.ts', import.meta.url), 'utf8');
const init = await readFile(new URL('../supabase/functions/paystack-init/index.ts', import.meta.url), 'utf8');
const verify = await readFile(new URL('../supabase/functions/paystack-verify/index.ts', import.meta.url), 'utf8');
const pricingMigration = await readFile(new URL('../supabase/migrations/20261227124000_sync_legacy_pro_plans_catalog.sql', import.meta.url), 'utf8');
const testerMigration = await readFile(new URL('../supabase/migrations/20261227124500_allowlisted_paystack_checkout_testing.sql', import.meta.url), 'utf8');
const liveEntitlementTestMigration = await readFile(new URL('../supabase/migrations/20261227125000_allowlisted_paystack_checkout_with_live_entitlements.sql', import.meta.url), 'utf8');
const unifiedModeMigration = await readFile(new URL('../supabase/migrations/20261227180000_unify_premium_mode_and_tester_checkout.sql', import.meta.url), 'utf8');

test('Paystack production checkout refuses test or unknown API keys', () => {
  assert.match(init, /PSK\.startsWith\("sk_live_"/);
  assert.match(verify, /PSK\.startsWith\("sk_live_"/);
});

test('Paystack webhook verifies modern timestamped signatures against raw bytes', () => {
  assert.match(webhook, /paystack-signature/);
  assert.match(webhook, /Math\.abs\(Math\.floor\(Date\.now\(\) \/ 1000\) - seconds\) > 300/);
  assert.match(webhook, /timestamp \+ "\."/);
  assert.match(webhook, /req\.arrayBuffer\(\)/);
  assert.match(webhook, /PAYSTACK_WEBHOOK_SECRET_OLD/);
});

test('legacy Paystack signature remains supported until modern signing is enabled', () => {
  assert.match(webhook, /x-paystack-signature/);
  assert.match(webhook, /if \(modernHeader && signingSecrets.length\)/);
  assert.match(webhook, /x-paystack-signature/);
});

test('webhook re-verifies successful charges and uses idempotent event storage', () => {
  assert.match(webhook, /transaction\/verify/);
  assert.match(webhook, /verified\.reference !== ref/);
  assert.match(webhook, /finalize_pro_payment/);
  assert.match(webhook, /insertError\.code !== "23505"/);
});

test('legacy admin catalogue is aligned to the authoritative Pro and Elite prices', () => {
  assert.match(pricingMigration, /"price":1500/);
  assert.match(pricingMigration, /"price":3500/);
  assert.match(pricingMigration, /"months":3/);
});

test('Paystack test checkout is separately allowlisted without granting free preview access', () => {
  assert.match(testerMigration, /paystack_test_emails/);
  assert.match(testerMigration, /m='test' and premium_mode='test' and is_tester and not is_preview/);
  assert.match(testerMigration, /can_subscribe/);
});

test('test checkout is restricted by pro_mode while the live Premium catalogue stays live', () => {
  assert.match(liveEntitlementTestMigration, /m='test' and premium_mode in/);
  assert.match(liveEntitlementTestMigration, /is_tester and not is_preview/);
  assert.match(liveEntitlementTestMigration, /paystack_test_emails/);
});


test('unified Premium TEST mode lets approved preview testers initialize checkout without opening it to ordinary students', () => {
  assert.match(unifiedModeMigration, /m='test' and premium_mode='test' and is_tester/);
  assert.doesNotMatch(unifiedModeMigration, /m='test' and premium_mode='test' and is_tester and not is_preview/);
  assert.match(unifiedModeMigration, /not paid_access\) and not unlimited_override/);
});
