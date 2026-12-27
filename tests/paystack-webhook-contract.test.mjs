import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const webhook = await readFile(new URL('../supabase/functions/paystack-webhook/index.ts', import.meta.url), 'utf8');
const init = await readFile(new URL('../supabase/functions/paystack-init/index.ts', import.meta.url), 'utf8');
const verify = await readFile(new URL('../supabase/functions/paystack-verify/index.ts', import.meta.url), 'utf8');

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
  assert.match(webhook, /if \(modernHeader\)/);
  assert.match(webhook, /webhook signing secret not configured/);
});

test('webhook re-verifies successful charges and uses idempotent event storage', () => {
  assert.match(webhook, /transaction\/verify/);
  assert.match(webhook, /verified\.reference !== ref/);
  assert.match(webhook, /finalize_pro_payment/);
  assert.match(webhook, /insertError\.code !== "23505"/);
});
