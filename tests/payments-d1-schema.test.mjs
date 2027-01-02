import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const migration = await readFile(new URL("../migrations/0038_paystack_operational_lifecycle.sql", import.meta.url), "utf8");

test("D1 owns the Paystack webhook, refund and receipt lifecycle", () => {
  for (const table of ["payment_webhook_events","payment_refunds","payment_receipt_deliveries"]) {
    assert.match(migration, new RegExp("CREATE TABLE IF NOT EXISTS " + table + " \\("));
  }
  assert.match(migration, /UNIQUE\(provider,payload_hash\)/);
  assert.match(migration, /REFERENCES payment_transactions\(id\)/);
  assert.match(migration, /REFERENCES student_profiles\(auth_user_id\)/);
  assert.match(migration, /signature_verified INTEGER NOT NULL DEFAULT 0/);
  assert.match(migration, /status IN \('received','processing','processed','ignored','failed'\)/);
  assert.match(migration, /UNIQUE\(payment_transaction_id,recipient_email\)/);
  assert.doesNotMatch(migration, /DROP TABLE|DROP COLUMN|DELETE FROM|TRUNCATE/i);
});
