import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";
const migration = readFileSync(new URL("../supabase/migrations/20261228230000_premium_launch_lock_and_countdown.sql", import.meta.url), "utf8");
const privatePlanMigration = readFileSync(new URL("../supabase/migrations/20261229090000_lock_premium_plan_surfaces_until_live.sql", import.meta.url), "utf8");
const adminApi = readFileSync(new URL("../api/admin.js", import.meta.url), "utf8");
const adminHtml = readFileSync(new URL("../admin/admin.html", import.meta.url), "utf8");
const worker = readFileSync(new URL("../src/index.mjs", import.meta.url), "utf8");
const ui = readFileSync(new URL("../premium-launch-ui.js", import.meta.url), "utf8");
const aiAccess = readFileSync(new URL("../prime-ai-access.js", import.meta.url), "utf8");
test("Premium launch is closed by default and LIVE restores the Basic/Pro/Elite entitlement matrix", () => {
  assert.match(migration, /when launch_mode='live' then true/);
  assert.match(migration, /when launch_mode='test' then tester/);
  assert.match(migration, /else false/);
  assert.match(migration, /else tier:='basic';/);
  assert.match(migration, /'premium_launch_mode','"off"'/);
  assert.match(migration, /'pro_mode','"off"'/);
  assert.match(migration, /premium_access_status\(\)->>''launch_mode'' in \(''test'',''live''\)/);
});
test("Practice and Mock Practice remain free and untouched by the Premium lock", () => {
  assert.match(migration, /free_keys text\[\] := array\['unlimited_practice','full_mock_exams','advanced_practice_modes'\]/);
  assert.match(migration, /feature_enabled:=true/);
  assert.match(migration, /and has_access;/);
});
test("Admin Premium control supports OFF, TEST and LIVE through the central master switch", () => {
  assert.match(adminApi, /PREMIUM_LAUNCH_MODES = \['off', 'test', 'live'\]/);
  assert.match(adminApi, /\['off', 'test', 'live'\]\.includes\(requestedMode\)/);
  assert.match(adminHtml, /value="live"/);
  assert.match(adminHtml, /Premium LIVE/);
  assert.match(adminHtml, /input\.addEventListener\('change'/);
  assert.match(adminHtml, /saveButton\.click\(\)/);
  assert.match(adminHtml, /Turn Premium LIVE ON/);
});
test("Premium feature cards show Coming Soon and standalone Premium routes are hard-blocked", () => {
  assert.match(worker, /premium-launch-ui\.js/);
  assert.match(ui, /practice|cbt|mock/);
  assert.match(ui, /Coming Soon/);
  assert.match(ui, /prime-premium-coming-soon/);
  assert.match(ui, /content:'🔒 Coming Soon'/);
  assert.doesNotMatch(ui, /prime-premium-countdown/);
  assert.match(ui, /renderBlockedPage/);
  assert.match(ui, /document\.body\.replaceChildren\(main\)/);
  assert.match(ui, /stopImmediatePropagation/);
  assert.match(ui, /has_premium_access === true/);
  assert.match(ui, /is_unlimited === true/);
  assert.match(ui, /setPlanEntryVisibility\(planLaunchLive\)/);
  assert.match(ui, /planLaunchLive = !result\.error && status\.launch_mode === "live"/);
  assert.match(ui, /ai-tutor\|ai-assistant\|ai-learning-tools\|gpa-cgpa-planner\|offline/);
  assert.match(ui, /window\.__primePremiumLaunchLive = true/);
  assert.match(aiAccess, /window\.__primePremiumLaunchLive === true/);
  assert.doesNotThrow(() => new vm.Script(ui));
});
test("LIVE plan management is connected to verified payment and Unlimited status", () => {
  assert.match(migration, /paid_access:=exists\(/);
  assert.match(migration, /unlimited_override:=exists/);
  assert.match(migration, /premium_mode=''live''/);
  assert.match(migration, /can_subscribe/);
  assert.match(migration, /plans/);
});

test("Plan entry points and plan metadata remain private until LIVE, separately from feature testing", () => {
  assert.match(privatePlanMigration, /can_manage'',\(premium_mode=''live''\)/);
  assert.match(privatePlanMigration, /plans'',case when premium_mode=''live''/);
  assert.match(privatePlanMigration, /premium_access_status\(\)->>''launch_mode'' = ''live''/);
  assert.match(ui, /href\.indexOf\('premium.html'\)/);
  assert.match(ui, /href\.indexOf\('transactions.html'\)/);
  assert.match(ui, /setPlanEntryVisibility\(false\)/);
});
