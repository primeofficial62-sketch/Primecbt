import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const home = readFileSync(new URL("../home.html", import.meta.url), "utf8");
const popup = readFileSync(new URL("../prime-pro-popup.js", import.meta.url), "utf8");

test("home loads the current Manage Your Plan UI before the private popup bridge", () => {
  const ui = home.indexOf("/pro-ui.js?v=20261224-plan-centered-one-tap-1");
  const bridge = home.indexOf("/prime-pro-popup.js?v=20261224-premium-dropdown-phase2");
  assert.ok(ui >= 0 && bridge > ui, "the current plan UI must load before its popup bridge");
  assert.doesNotMatch(home, /prime-pro-popup\\.css\\?v=20261222-test2/);
});

test("legacy home popup is replaced by the current Premium introduction and plan screen", () => {
  assert.match(popup, /window\\.PrimePro\\.init\\(client, \\{ intro: false \\}\\)/);
  assert.match(popup, /window\\.PrimePro\\.openIntro\\(\\)/);
  assert.match(popup, /window\\.location\\.assign\\('\\/premium\\.html'\\)/);
  assert.doesNotMatch(popup, /primeProPreview|pp-sheet|Choose your PRIME CBT plan/);
});

test("home preview entry and automatic popup require server allowlist approval", () => {
  assert.match(popup, /client\\.rpc\\('prime_pro_popup_status'\\)/);
  assert.match(popup, /access\\.enabled !== true \\|\\| access\\.allowed !== true/);
  assert.match(popup, /entry\\.hidden = true/);
  assert.match(popup, /Access check failed; dropdown entry remains hidden/);
});

test("home premium intro is locked before opening and cannot replay on repeated auth events", () => {
  assert.match(popup, /inFlightUser/);
  assert.match(popup, /if \\(!userId \\|\\| startedUser === userId \\|\\| inFlightUser === userId\\) return/);
  assert.match(popup, /localStorage\\.setItem\\(popupKey, '1'\\)/);
  assert.doesNotMatch(popup, /started = false;\\s*startForUser\\(session\\.user\\)/);
  assert.match(popup, /entryBound/);
});
