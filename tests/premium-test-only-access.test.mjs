import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const migration = readFileSync(new URL("../supabase/migrations/20261227200000_premium_test_accounts_only.sql", import.meta.url), "utf8");
const rpcMigration = readFileSync(new URL("../supabase/migrations/20261227201000_premium_tester_rpc_hardening.sql", import.meta.url), "utf8");
const freePracticeMigration = readFileSync(new URL("../supabase/migrations/20261228230000_premium_launch_lock_and_countdown.sql", import.meta.url), "utf8");
const adminApi = readFileSync(new URL("../api/admin.js", import.meta.url), "utf8");
const premiumPage = readFileSync(new URL("../premium.html", import.meta.url), "utf8");
const proUi = readFileSync(new URL("../pro-ui.js", import.meta.url), "utf8");

test("Premium database authorization keeps TEST restricted and opens Basic plan entitlements only in LIVE", () => {
  assert.match(freePracticeMigration, /when launch_mode='test' then tester/);
  assert.match(freePracticeMigration, /'can_view_premium',launch_mode in \('test','live'\)/);
  assert.match(freePracticeMigration, /'is_preview',\(tester and launch_mode='test'\)/);
  assert.match(freePracticeMigration, /'can_manage',(is_tester or premium_mode=''live'')/);
  assert.match(freePracticeMigration, /'plans',case when (is_tester or premium_mode=''live'') then/);
  assert.match(migration, /public\.premium_access_status\(\)->>'is_preview'='true'/);
});

test("verified LIVE subscriptions and Unlimited grants are recognized only after the global launch switch is LIVE", () => {
  assert.match(freePracticeMigration, /unlimited_access:=exists/);
  assert.match(freePracticeMigration, /paid_access:=public\.is_pro\(uid\);/);
  assert.match(freePracticeMigration, /'can_subscribe',\(\(is_tester and m=''test'' and premium_mode=''test''\) or premium_mode=''live''\)/);
  assert.match(freePracticeMigration, /and has_access/);
  assert.match(adminApi, /Premium access can only be OFF, TEST or LIVE/);
});

test("core Practice and Mock Practice remain free while all other features follow the launch mode and plan matrix", () => {
  assert.match(freePracticeMigration, /if feature_key=any\(free_keys\) then/);
  assert.match(freePracticeMigration, /feature_enabled:=true/);
  assert.match(freePracticeMigration, /and has_access/);
});

test("legacy grace-period, waitlist and test-purchase RPCs also require an approved tester", () => {
  assert.match(rpcMigration, /status ->> 'is_preview'/);
  assert.match(rpcMigration, /public\.premium_access_status\(\)->>'is_preview'/);
  assert.match(rpcMigration, /public\.pro_mode\(\) <> 'test'/);
  assert.match(rpcMigration, /revoke all on function public\.pro_test_purchase\(text\) from public, anon/);
});

test("student Premium page and UI fail closed for non-test accounts", () => {
  assert.match(premiumPage, /access\.can_manage!==true/);
  assert.match(premiumPage, /access\.can_subscribe!==true/);
  assert.match(proUi, /access\.is_tester === true && access\.is_preview === true && access\.can_manage === true/);
});

test("test-account removal clears all three synchronized allowlists", () => {
  const remove = adminApi.slice(adminApi.indexOf("async premium_test_account_remove"), adminApi.indexOf("async premium_set"));
  assert.match(remove, /premium_preview_emails,pro_test_emails,paystack_test_emails/);
  assert.match(remove, /'premium_preview_emails', 'pro_test_emails', 'paystack_test_emails'/);
});

const basicTierMigration = readFileSync(new URL("../supabase/migrations/20261228112000_premium_test_accounts_start_basic.sql", import.meta.url), "utf8");

test("allowlisted test accounts default to Basic instead of Elite", () => {
  assert.match(basicTierMigration, /else tier:=''basic''; end if;/);
  assert.match(basicTierMigration, /Could not safely locate the Premium test-account default tier branch/);
});

test("tester status alone never marks a student as Pro", () => {
  assert.match(basicTierMigration, /replace\(v_new, 'pro:=is_tester;'/);
  assert.match(basicTierMigration, /replace\(v_new, 'when is_tester then ''pro_1m'''/);
  assert.match(basicTierMigration, /replace\(v_new, 'when is_tester and not paid_access then ''Premium Test Access'''/);
  assert.match(basicTierMigration, /replace\(v_new, 'and not paid_access and not unlimited_override,'/);
});


const testerSwitchMigration = readFileSync(new URL("../supabase/migrations/20261228105642_premium_testers_can_switch_paid_plans.sql", import.meta.url), "utf8");

test("approved test accounts can switch from Pro to Elite and Elite to Pro while Unlimited stays non-purchasable", () => {
  assert.match(testerSwitchMigration, /can_subscribe.*is_tester and m=''test'' and premium_mode=''test'' and not unlimited_override/);
  assert.match(testerSwitchMigration, /Could not safely locate the Premium tester checkout eligibility expression/);
  assert.match(adminApi, /Premium access can only be OFF, TEST or LIVE/);
});
