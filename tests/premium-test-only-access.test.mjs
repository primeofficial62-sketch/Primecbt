import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const migration = readFileSync(new URL("../supabase/migrations/20261228112000_premium_test_accounts_start_basic.sql", import.meta.url), "utf8");

test("allowlisted test accounts default to Basic instead of Elite", () => {
  assert.match(migration, /else tier:=''basic''; end if;/);
  assert.match(migration, /Could not safely locate the Premium test-account default tier branch/);
});

test("tester status alone never marks a student as Pro", () => {
  assert.match(migration, /pro:=coalesce\(premium_status->>'plan_tier','basic'\) in \('pro','elite'\) or unlimited_override/);
  assert.match(migration, /when pro then 'pro_1m'/);
  assert.match(migration, /when pro and not paid_access then 'Premium Test Access'/);
  assert.match(migration, /and not pro,/);
});
