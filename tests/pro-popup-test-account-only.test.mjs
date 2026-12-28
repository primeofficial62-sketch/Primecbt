import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const source = readFileSync(new URL("../pro-ui.js", import.meta.url), "utf8");
const welcomePopup = readFileSync(new URL("../prime-pro-popup.js", import.meta.url), "utf8");

test("automatic welcome popup remains limited to approved test accounts", () => {
  assert.match(welcomePopup, /prime_pro_popup_status/);
  assert.match(welcomePopup, /if \(access\.allowed !== true\)/);
  assert.match(welcomePopup, /if \(access\.enabled !== true\)/);
  assert.match(welcomePopup, /window\.PrimePro\.openIntro\(\)/);
  assert.match(welcomePopup, /entry\.hidden = true/);
  assert.match(welcomePopup, /window\.PrimePro\.init\(client, \{ intro: false \}\)/);
});

test("Manage Your Plan follows live plan status while automatic intro remains test-only", () => {
  assert.match(source, /function loadPopupAccess\(force\)/);
  assert.match(source, /load\(!!force\)\.then/);
  assert.match(source, /access\.is_tester === true && access\.is_preview === true && access\.can_manage === true/);
  assert.match(source, /if \(introScheduled \|\| !popupAllowed \|\| !introOn \|\| !st \|\| !st\.can_subscribe \|\| st\.is_pro \|\| !\(st\.is_preview \|\| st\.is_tester\)\) return/);
  assert.match(source, /async function openPlans\(\) \{[\s\S]*?if \(!await loadPopupAccess\(true\)\)/);
  assert.match(source, /async function openIntro\(\) \{[\s\S]*?if \(!await loadPopupAccess\(true\)\)/);
  assert.match(source, /primeIntroExplore/);
  assert.match(source, /window\.location\.assign\('\/premium\.html'\)/);
});

test("LIVE unlocks plan management while the automatic intro remains test-account only", () => {
  assert.match(source, /popupAllowed = !!\(access && access\.is_tester === true && access\.is_preview === true && access\.can_manage === true\)/);
  assert.doesNotMatch(source, /access\.is_unlimited === true/);
});
