import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const ui = readFileSync(new URL('../pro-ui.js', import.meta.url), 'utf8');
const init = readFileSync(new URL('../supabase/functions/paystack-init/index.ts', import.meta.url), 'utf8');
const premium = readFileSync(new URL('../premium.html', import.meta.url), 'utf8');
const migration = readFileSync(new URL('../supabase/migrations/20261228130000_create_pro_subscriptions_and_payment_activation.sql', import.meta.url), 'utf8');

test('Paystack returns to the authenticated Premium page, not the public welcome route', () => {
  assert.match(init, /callback_url:\s*`\$\{site\}\/premium\.html\?payment_ref=\$\{reference\}`/);
  assert.match(premium, /paymentReturn = new URLSearchParams\(window\.location\.search\)\.has\('payment_ref'\)/);
});

test('payment callback waits for server verification and displays the receipt before plan page', () => {
  assert.match(ui, /await resume\(\)/);
  assert.match(ui, /receiptPending = true/);
  assert.match(ui, /Continue to my plan/);
  assert.match(ui, /refresh\(\)\.then\(function \(\) \{ openPlans\(\); \}\)/);
  assert.match(premium, /hasPendingReceipt\(\)/);
});

test('verified payments create durable subscription history with user-only read access', () => {
  assert.match(migration, /create table if not exists public\.pro_subscriptions/i);
  assert.match(migration, /references public\.pro_payments\(id\)/i);
  assert.match(migration, /using \(auth\.uid\(\) = user_id\)/i);
  assert.match(migration, /insert into pro_subscriptions/i);
  assert.match(migration, /on conflict \(reference\) do update/i);
  assert.match(migration, /mark_pro_subscription_refunded/i);
});
