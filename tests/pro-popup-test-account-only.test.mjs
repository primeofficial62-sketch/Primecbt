import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const source = readFileSync(new URL("../pro-ui.js", import.meta.url), "utf8");
const welcomePopup = readFileSync(new URL("../prime-pro-popup.js", import.meta.url), "utf8");

test("automatic welcome popup remains limited to approved test accounts", () => {
  assert.match(welcomePopup, /prime_pro_popup_status/);
  assert.match(welcomePopup, /access\\.enabled !== true \\|\\| access\\.allowed !== true/);
  assert.match(welcomePopup, /window\\.PrimePro\\.openIntro\\(\\)/);
  assert.match(welcomePopup, /entry\\.hidden = true/);
  assert.match(welcomePopup, /window\\.PrimePro\\.init\\(client, \\{ intro: false \\}\\)/);
});

test("Manage Your Plan follows live plan status while automatic intro remains test-only", () => {
  assert.match(source, /function loadPopupAccess\\(force\\)/);
  assert.match(source, /load\\(!!force\\)\\.then/);
  assert.match(source, /access\\.can_manage === true \\|\\| access\\.can_subscribe === true/);
  assert.match(source, /if \\(introScheduled \\|\\| !popupAllowed \\|\\| !introOn \\|\\| !st \\|\\| !st\\.can_subscribe \\|\\| st\\.is_pro \\|\\| !\\(st\\.is_preview \\|\\| st\\.is_tester\\)\\) return/);
  assert.match(source, /async function openPlans\\(\\) \\{[\\s\\S]*?if \\(!await loadPopupAccess\\(true\\)\\)/);
  assert.match(source, /async function openIntro\\(\\) \\{[\\s\\S]*?if \\(!await loadPopupAccess\\(true\\)\\)/);
  assert.match(source, /primeIntroExplore/);
  assert.match(source, /window\\.location\\.assign\\('\\/premium\\.html'\\)/);
});

test("public users receive Manage Your Plan when Premium and subscription sales are live", () => {
  assert.match(source, /if \\(!s \\|\\| !popupAllowed\\) return/);
  assert.match(source, /if \\(s\\.is_pro\\)/);
  assert.match(source, /else if \\(s\\.can_subscribe\\)/);
  assert.match(source, /access\\.is_unlimited === true/);
});
