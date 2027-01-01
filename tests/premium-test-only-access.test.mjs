import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const rpcMigration = readFileSync(new URL("../supabase/migrations/20261227201000_premium_tester_rpc_hardening.sql", import.meta.url), "utf8");
const launchMigration = readFileSync(new URL("../supabase/migrations/20261228230000_premium_launch_lock_and_countdown.sql", import.meta.url), "utf8");
const privatePlanMigration = readFileSync(new URL("../supabase/migrations/20261229090000_lock_premium_plan_surfaces_until_live.sql", import.meta.url), "utf8");
const metadataMigration = readFileSync(new URL("../supabase/migrations/20261229100000_hide_prelaunch_plan_metadata.sql", import.meta.url), "utf8");
const testPlanSurfaceMigration = readFileSync(new URL("../supabase/migrations/20261229183924_prime_cbt_test_plan_surface_visibility.sql", import.meta.url), "utf8");
const testerCatalogueMigration = readFileSync(new URL("../supabase/migrations/20261229223000_restore_test_plan_catalogue_visibility.sql", import.meta.url), "utf8");
const transactions = readFileSync(new URL("../transactions.html", import.meta.url), "utf8");
const launchUi = readFileSync(new URL("../premium-launch-ui.js", import.meta.url), "utf8");
const adminApi = readFileSync(new URL("../api/admin.js", import.meta.url), "utf8");
const premiumPage = readFileSync(new URL("../premium.html", import.meta.url), "utf8");
const proUi = readFileSync(new URL("../pro-ui.js", import.meta.url), "utf8");
const profile = readFileSync(new URL("../profile.html", import.meta.url), "utf8");

test("Premium OFF locks paid features; TEST stays allowlisted; LIVE applies plan entitlements", () => {
  assert.match(launchMigration, /when launch_mode='test' then tester/);
  assert.match(launchMigration, /when launch_mode='live' then true/);
  assert.match(launchMigration, /else false/);
  assert.match(launchMigration, /'premium_launch_mode','"off"'/);
  assert.match(launchMigration, /'pro_mode','"off"'/);
  assert.match(launchMigration, /'is_preview',\(tester and launch_mode='test'\)/);
  assert.match(launchMigration, /'has_premium_access',\(launch_mode in \('test','live'\) and/);
});

test("Every non-Practice Premium feature remains locked until the central switch is LIVE", () => {
  assert.match(launchMigration, /and has_access;/);
  assert.doesNotMatch(launchMigration, /basic_free_keys/);
  assert.match(launchMigration, /free_keys text\[\] := array\['unlimited_practice','full_mock_exams','advanced_practice_modes'\]/);
});

test("Basic quota bypass is not accidentally treated as paid Unlimited access", () => {
  assert.match(launchMigration, /'has_premium_access',\(launch_mode in \('test','live'\) and \(paid_access or unlimited_access or/);
  assert.match(launchMigration, /paid_access:=exists\(/);
  assert.match(launchMigration, /unlimited_override:=exists/);
});

test("Admin OFF, TEST and LIVE all use the same Premium master switch", () => {
  assert.match(adminApi, /PREMIUM_LAUNCH_MODES = \['off', 'test', 'live'\]/);
  assert.match(adminApi, /\['off', 'test', 'live'\]\.includes\(requestedMode\)/);
  assert.match(adminApi, /Premium access can only be OFF, TEST or LIVE/);
});

test("LIVE opens plans to eligible users and TEST opens plans only to approved testers", () => {
  assert.match(launchMigration, /premium_mode=''live''/);
  assert.match(launchMigration, /can_subscribe/);
  assert.match(launchMigration, /plans/);
  assert.match(launchMigration, /premium_access_status\(\)->>''launch_mode'' in \(''test'',''live''\)/);
  assert.match(premiumPage, /access\.can_manage!==true/);
  assert.match(premiumPage, /access\.can_subscribe!==true/);
  assert.match(proUi, /access\.can_manage === true/);
  assert.match(proUi, /access\.premium_mode === 'live'/);
  assert.match(proUi, /access\.premium_mode === 'test'/);
  assert.ok(profile.includes("api('/api/dashboard')"));
  assert.match(profile, /premiumTestShortcut'\)\.hidden = true/);
  assert.doesNotMatch(profile, /premiumGate|premium_access_status|pro_status\(/);
  assert.match(testPlanSurfaceMigration, /premium_mode=''live'' or \(premium_mode=''test'' and \(is_tester or unlimited_override\)\)/);
  assert.match(premiumPage, /access\.premium_mode==='test'/);
  assert.match(privatePlanMigration, /can_manage'',\(premium_mode=''live''\)/);
  assert.match(privatePlanMigration, /launch_mode'' = ''live''/);
});

test("Legacy grace-period, waitlist and test-purchase RPCs retain their tester checks", () => {
  assert.match(rpcMigration, /status ->> 'is_preview'/);
  assert.match(rpcMigration, /public\.premium_access_status\(\)->>'is_preview'/);
  assert.match(rpcMigration, /public\.pro_mode\(\) <> 'test'/);
  assert.match(rpcMigration, /revoke all on function public\.pro_test_purchase\(text\) from public, anon/);
});

test("OFF blocks plan management; TEST exposes the plan catalog only to approved testers", () => {
  assert.match(privatePlanMigration, /can_subscribe'',premium_mode=''live''/);
  assert.match(privatePlanMigration, /plans'',case when premium_mode=''live''/);
  assert.match(privatePlanMigration, /basic_benefits'',case when premium_mode=''live''/);
  assert.match(testPlanSurfaceMigration, /premium_mode=''live'' or \(premium_mode=''test'' and \(is_tester or unlimited_override\)\)/);
  assert.match(testPlanSurfaceMigration, /Could not locate plan visibility gates/);
  assert.match(privatePlanMigration, /get_course_topics_catalog/);
});

test("Prelaunch metadata stays hidden for ordinary users; the later TEST migration exposes it only to testers", () => {
  assert.match(metadataMigration, /'plan_name'',case when premium_mode=''live'' then/);
  assert.match(metadataMigration, /'plan_code'',case when premium_mode=''live'' then/);
  assert.match(metadataMigration, /'is_unlimited'',unlimited_override and premium_mode=''live''/);
  assert.match(metadataMigration, /'is_preview'',is_tester and premium_mode=''live''/);
  assert.match(testPlanSurfaceMigration, /is_tester or unlimited_override/);
});

test("Transactions remain private to eligible users and approved testers in TEST", () => {
  assert.match(transactions, /planAccess\.premium_mode==='test'/);
  assert.match(transactions, /eq\('user_id',user\.id\)/);
  assert.match(launchUi, /href\.indexOf\('transactions\.html'\)/);
  assert.match(metadataMigration, /'plan_name'',case when premium_mode=''live'' then/);
});

test("Approved testers can see and manage the plan catalogue in TEST without unlocking Premium features", () => {
  assert.match(testerCatalogueMigration, /''is_test'',\(tester and launch_mode=''test''\)/);
  assert.match(testerCatalogueMigration, /''can_view_premium'',\(tester and launch_mode=''test''\)/);
  assert.match(launchUi, /function setTestPlanAccess\(\)/);
  assert.match(launchUi, /status\.launch_mode === "test" && status\.is_test === true/);
  assert.match(launchUi, /setPlanEntryVisibility\(planLaunchLive \|\| planTestAccess\)/);
  assert.match(launchUi, /decoratePremiumEntryPoints\(\)/);
  assert.match(testerCatalogueMigration, /Basic users remain Basic/);
});
