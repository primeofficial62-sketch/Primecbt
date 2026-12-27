import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const [helper, verify, webhook, ui, migration] = await Promise.all([
  readFile(new URL("../supabase/functions/_shared/pro-payment-receipt.ts", import.meta.url), "utf8"),
  readFile(new URL("../supabase/functions/paystack-verify/index.ts", import.meta.url), "utf8"),
  readFile(new URL("../supabase/functions/paystack-webhook/index.ts", import.meta.url), "utf8"),
  readFile(new URL("../pro-ui.js", import.meta.url), "utf8"),
  readFile(new URL("../supabase/migrations/20261227160000_prime_payment_receipts_email.sql", import.meta.url), "utf8"),
]);

test("receipt email is idempotently claimed only for finalized successful payments", () => {
  assert.match(migration, /status = 'success'/);
  assert.match(migration, /receipt_email_sent_at is null/);
  assert.match(migration, /claim_pro_payment_receipt_email/);
  assert.match(helper, /claim_pro_payment_receipt_email/);
  assert.match(helper, /receipt_email_status: "sent"/);
  assert.match(helper, /receipt_email_status: "failed"/);
});

test("verified callback and Paystack webhook both trigger branded receipt email delivery", () => {
  assert.match(verify, /sendProPaymentReceipt\(admin, reference/);
  assert.match(webhook, /sendProPaymentReceipt\(admin, ref/);
  assert.match(helper, /api\.brevo\.com\/v3\/smtp\/email/);
  assert.match(helper, /BREVO_API_KEY/);
  assert.match(helper, /PRIME CBT/);
  assert.match(helper, /Transaction reference/);
  assert.match(helper, /Payment status/);
  assert.match(helper, /TOTAL PAID/);
});

test("student receipt shows complete transaction details and PDF plus PNG download actions", () => {
  assert.match(ui, /Payment confirmed/);
  assert.match(ui, /Download PDF/);
  assert.match(ui, /Download image/);
  assert.match(ui, /downloadReceiptImage/);
  assert.match(ui, /Transaction reference/);
  assert.match(ui, /Payment provider/);
  assert.match(ui, /receipt_email_status/);
  assert.doesNotMatch(ui, /emailed: false/);
});
