import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";
const migration = readFileSync(new URL("../supabase/migrations/20261228230000_premium_launch_lock_and_countdown.sql", import.meta.url), "utf8");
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
test("Countdown is injected across student pages, uses WAT launch time and excludes Practice", () => {
  assert.match(worker, /premium-launch-ui\.js/);
  assert.match(ui, /2026-12-29T21:00:00\+01:00/);
  assert.match(ui, /practice|cbt|mock/);
  assert.match(ui, /Coming Soon/);
  assert.match(ui, /prime-premium-countdown/);
  assert.match(ui, /el\.appendChild\(countdown\)/);
  assert.doesNotMatch(ui, /document\.body\.insertBefore\(banner/);
  assert.match(ui, /primeAiAccessNotice/);
  assert.match(ui, /window\.location\.reload\(\)/);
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
