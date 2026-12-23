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
