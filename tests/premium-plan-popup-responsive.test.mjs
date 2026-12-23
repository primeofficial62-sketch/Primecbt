import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const source = readFileSync(new URL("../pro-ui.js", import.meta.url), "utf8");
const activeRules = source.slice(source.indexOf("/* Exact compact Manage Your Plan sizing."));

test("Manage Your Plan uses the requested moderate phone dimensions", () => {
  assert.match(activeRules, /\.mp-orb\{width:64px!important;height:64px!important/);
  assert.match(activeRules, /\.mp-tabs\{height:40px!important;min-height:40px!important/);
  assert.match(activeRules, /\.mp-tab\{height:36px!important;min-height:36px!important;font-size:14px!important/);
  assert.match(activeRules, /\.mp-price\{font-size:30px!important/);
  assert.match(activeRules, /\.mp-features-title\{font-size:15px!important/);
  assert.match(activeRules, /\.mp-features li\{font-size:13px!important;line-height:1\.3!important;gap:6px!important/);
  assert.match(activeRules, /\.mp-card\{[^}]*padding:16px!important/);
  assert.match(activeRules, /\.mp-unsure\{[^}]*padding:12px!important/);
  assert.match(activeRules, /\.mp-unsure-copy strong\{font-size:14px!important/);
  assert.match(activeRules, /\.mp-unsure-copy span\{display:block!important;font-size:12px!important/);
  assert.match(activeRules, /\.mp-status\{[^}]*font-size:12px!important/);
  assert.match(activeRules, /\.mp-continue\{[^}]*height:44px!important;min-height:44px!important/);
  assert.match(activeRules, /gap:12px!important/);
});

test("Manage Your Plan keeps the Continue action above bottom navigation", () => {
  assert.match(activeRules, /padding:12px 12px calc\(88px \+ env\(safe-area-inset-bottom,0px\)\)!important/);
  assert.match(activeRules, /max-height:calc\(100dvh - 112px - env\(safe-area-inset-bottom,0px\)\)!important/);
  assert.match(activeRules, /\.mp-card\{[^}]*flex:1 1 auto!important;overflow-y:auto!important/);
  assert.match(activeRules, /\.mp-shell\{[^}]*overflow:hidden!important/);
  assert.doesNotMatch(activeRules, /zoom\s*:|transform\s*:\s*scale\(/);
});

test("Manage Your Plan scales moderately on tablets and desktops", () => {
  assert.match(activeRules, /@media\(min-width:600px\) and \(max-width:899px\)/);
  assert.match(activeRules, /width:min\(72vw,560px\)!important;max-width:560px!important/);
  assert.match(activeRules, /@media\(min-width:900px\)/);
  assert.match(activeRules, /width:min\(54vw,620px\)!important;max-width:620px!important/);
});

test("Short phone screens keep the shell fixed and allow only the middle to scroll", () => {
  assert.match(activeRules, /@media\(max-height:620px\)/);
  assert.match(activeRules, /max-height:calc\(100dvh - 96px - env\(safe-area-inset-bottom,0px\)\)!important/);
  assert.match(activeRules, /\.mp-card\{[^}]*overflow-y:auto!important/);
});
