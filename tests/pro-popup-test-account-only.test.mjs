import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
const source = readFileSync(new URL("../pro-ui.js", import.meta.url), "utf8");
const welcomePopup = readFileSync(new URL("../prime-pro-popup.js", import.meta.url), "utf8");
const privatePlanMigration = readFileSync(new URL("../supabase/migrations/20261229090000_lock_premium_plan_surfaces_until_live.sql", import.meta.url), "utf8");

test("automatic welcome popup remains disabled until Premium is LIVE", () => {
  assert.match(welcomePopup, /prime_pro_popup_status/);
  assert.match(welcomePopup, /if \(access\.allowed !== true\)/);
  assert.match(welcomePopup, /if \(access\.enabled !== true\)/);
  assert.match(welcomePopup, /window\.PrimePro\.openIntro\(\)/);
  assert.match(welcomePopup, /entry\.hidden = true/);
  assert.match(welcomePopup, /window\.PrimePro\.init\(client, \{ intro: false \}\)/);
});

test("Manage Your Plan supports LIVE while automatic welcome remains tester-only", () => {
  assert.match(source, /function loadPopupAccess\(force\)/);
  assert.match(source, /load\(!!force\)\.then/);
  assert.match(source, /access\.can_manage === true/);
  assert.match(source, /access\.premium_mode === 'live' \|\| access\.mode === 'live'/);
  assert.match(source, /!\(st\.is_preview \|\| st\.is_tester\)/);
  assert.match(source, /async function openPlans\(\) \{[\s\S]*?if \(!await loadPopupAccess\(true\)\)/);
  assert.match(source, /async function openIntro\(\) \{[\s\S]*?if \(!await loadPopupAccess\(true\)\)/);
  assert.match(source, /primeIntroExplore/);
  assert.match(source, /window\.location\.assign\('\/premium\.html'\)/);
});

test("LIVE plan access does not rely on a tester or Unlimited bypass", () => {
  assert.match(source, /popupAllowed = !!\(access && access\.can_manage === true/);
  assert.doesNotMatch(source, /access\.is_unlimited === true/);
});

test("server-side popup gate uses LIVE rather than the tester email allowlist", () => {
  assert.match(privatePlanMigration, /'allowed', v_mode = 'live'/);
  assert.match(privatePlanMigration, /'enabled', v_mode = 'live' AND v_enabled/);
});
