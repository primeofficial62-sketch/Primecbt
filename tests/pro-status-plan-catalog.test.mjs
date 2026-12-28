import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const migration = readFileSync(new URL("../supabase/migrations/20261223133000_pro_status_catalog_for_unlimited_accounts.sql", import.meta.url), "utf8");

test("signed-in unlimited accounts receive the active plan catalogue", () => {
  assert.match(migration, /'plans',case when uid is not null then coalesce/i);
  assert.doesNotMatch(migration, /'plans',case when uid is not null and not unlimited_override/i);
});

test("catalog visibility does not grant subscription or payment entitlement", () => {
  assert.match(migration, /'can_subscribe',\(uid is not null\) and \(not pro\) and m='live'/i);
  assert.match(migration, /'is_unlimited',unlimited_override/i);
  assert.match(migration, /'plan',case when unlimited_override then 'unlimited'/i);
});
