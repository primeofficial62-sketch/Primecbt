import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const verify = await readFile(new URL('../supabase/functions/paystack-verify/index.ts', import.meta.url), 'utf8');
const webhook = await readFile(new URL('../supabase/functions/paystack-webhook/index.ts', import.meta.url), 'utf8');
const receipt = await readFile(new URL('../supabase/functions/_shared/pro-payment-receipt.ts', import.meta.url), 'utf8');
const migration = await readFile(new URL('../supabase/migrations/20261227160000_prime_payment_receipts_email.sql', import.meta.url), 'utf8');
const ui = await readFile(new URL('../pro-ui.js', import.meta.url), 'utf8');

test('receipt email is sent only for successful, server-verified payments', () => {
  assert.match(verify, /sendProPaymentReceipt\(admin, reference/);
  assert.match(webhook, /verified\.status !== "success"/);
  assert.match(webhook, /sendProPaymentReceipt\(admin, ref/);
  assert.match(receipt, /existing\.status !== "success"/);
  assert.match(receipt, /https:\/\/api\.brevo\.com\/v3\/smtp\/email/);
});

test('receipt email delivery is claimed atomically and can retry after failure', () => {
  assert.match(migration, /claim_pro_payment_receipt_email/);
  assert.match(migration, /receipt_email_claimed_at < now\(\) - interval '5 minutes'/);
  assert.match(migration, /receipt_email_attempts = receipt_email_attempts \+ 1/);
  assert.match(receipt, /receipt_email_status: "failed"/);
  assert.match(receipt, /receipt_email_sent_at: new Date\(\)\.toISOString\(\)/);
});

test('receipt contains customer, plan, payment, reference and valid-until details', () => {
  for (const label of ['Customer', 'Email', 'Plan', 'Duration', 'Payment date', 'Valid until', 'Payment method', 'Payment provider', 'Transaction reference', 'Receipt number', 'Payment status', 'Currency']) {
    assert.ok(receipt.includes(label), 'missing receipt field: ' + label);
  }
  assert.match(receipt, /profiles.*plan_expires_at/s);
  assert.match(receipt, /BREVO_SENDER_EMAIL/);
  assert.match(receipt, /BREVO_SENDER_NAME/);
});

test('site immediately displays the receipt with PDF and PNG download options', () => {
  assert.match(ui, /receipt\(\{/);
  assert.match(ui, /Download PDF/);
  assert.match(ui, /Download image/);
  assert.match(ui, /downloadReceiptImage/);
  assert.match(ui, /window\.print\(\)/);
});
