import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const source = readFileSync(new URL("../pro-ui.js", import.meta.url), "utf8");

test("Manage Your Plan popup is constrained to the usable viewport", () => {
  assert.match(source, /max-height:94vh!important;max-height:94dvh!important/);
  assert.match(source, /max-height:96vh!important;max-height:96dvh!important/);
  assert.match(source, /overscroll-behavior:contain!important/);
  assert.match(source, /overflow-y:auto!important/);
});

test("Manage Your Plan scales its layout for narrow, zoomed, and short screens", () => {
  assert.match(source, /@media\(max-width:480px\)/);
  assert.match(source, /@media\(max-height:700px\)/);
  assert.match(source, /@media\(max-height:540px\)/);
  assert.match(source, /font-size:clamp\(1\.55rem,4\.2vw,2\.35rem\)/);
  assert.match(source, /min-height:0!important;padding:clamp\(12px,2\.5vh,22px\)/);
});


test("Manage Your Plan uses full-screen compact and comfortable phone layouts", () => {
  assert.match(source, /height:100dvh!important/);
  assert.match(source, /@media\(max-width:390px\)/);
  assert.match(source, /safe-area-inset-bottom/);
  assert.match(source, /grid-template-rows:auto auto auto minmax\(0,1fr\) auto/);
});

test("Manage Your Plan uses a centered 80% tablet popup capped at 700px", () => {
  assert.match(source, /@media\(min-width:600px\) and \(max-width:899px\)/);
  assert.match(source, /width:80vw!important;max-width:700px!important/);
});

test("Manage Your Plan uses a two-column desktop layout capped at 1000px", () => {
  assert.match(source, /@media\(min-width:900px\)/);
  assert.match(source, /width:min\(94vw,1000px\)!important;max-width:1000px!important/);
  assert.match(source, /grid-template-columns:minmax\(0,\.88fr\) minmax\(0,1\.12fr\)!important/);
  assert.match(source, /\.mp-card\{display:contents!important/);
  assert.match(source, /\.mp-continue\{min-height:clamp\(48px,7vh,60px\)!important/);
});


test("Manage Your Plan popup is deliberately compact on phones, tablets and desktop", () => {
  assert.match(source, /width:92vw!important;max-width:430px!important;height:88dvh!important/);
  assert.match(source, /width:96vw!important;max-width:390px!important;height:92dvh!important/);
  assert.match(source, /width:70vw!important;max-width:560px!important;height:84dvh!important/);
  assert.match(source, /width:min\(78vw,780px\)!important;max-width:780px!important;height:min\(82dvh,760px\)!important/);
  assert.match(source, /background:rgba\(3,8,18,\.78\)!important/);
  assert.match(source, /\.mp-continue\{min-height:42px!important/);
});
