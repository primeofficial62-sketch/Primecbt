import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const source = readFileSync(new URL("../pro-ui.js", import.meta.url), "utf8");

test("Manage Your Plan is a genuinely compact centered dialog on phones", () => {
  assert.match(source, /width:min\(78vw,320px\)!important;max-width:320px!important;height:64dvh!important;max-height:64dvh!important/);
  assert.match(source, /background:rgba\(3,8,18,\.78\)!important/);
  assert.match(source, /align-items:center!important;justify-content:center!important/);
  assert.match(source, /display:flex!important;flex-direction:column!important/);
  assert.match(source, /overflow-y:auto!important/);
});

test("Manage Your Plan content and primary action remain usable in a compact dialog", () => {
  assert.match(source, /max-height:30dvh!important;flex:none!important;overflow-y:auto!important/);
  assert.match(source, /\.mp-continue\{width:100%!important;min-height:40px!important/);
  assert.match(source, /safe-area-inset-bottom/);
  assert.match(source, /overscroll-behavior:contain!important/);
});

test("Manage Your Plan adapts compactly to short screens and tablets", () => {
  assert.match(source, /@media\(max-height:620px\)/);
  assert.match(source, /@media\(min-width:600px\)/);
  assert.match(source, /width:min\(60vw,360px\)!important;max-width:360px!important;height:68dvh!important;max-height:68dvh!important/);
});

test("Manage Your Plan stays constrained on desktop", () => {
  assert.match(source, /@media\(min-width:900px\)/);
  assert.match(source, /width:min\(48vw,480px\)!important;max-width:480px!important;height:68dvh!important;max-height:68dvh!important/);
});

test("Legacy full-screen panel sizing is not reintroduced in the active layout", () => {
  const activeRules = source.slice(source.indexOf("/* Compact Manage Your Plan dialog:"));
  assert.doesNotMatch(activeRules, /width:100%!important;max-width:none!important;height:100%!important;max-height:100%!important/);
  assert.doesNotMatch(activeRules, /width:92vw!important;max-width:430px!important;height:88dvh!important/);
});
