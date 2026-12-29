import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const ui = readFileSync(new URL("../premium-launch-ui.js", import.meta.url), "utf8");

test("locked Premium coming-soon cards use a fully opaque navy surface", () => {
  assert.match(ui, /\.prime-premium-coming-soon\{[^}]*background:#142038!important/);
  assert.match(ui, /\.prime-premium-coming-soon\{[^}]*background-color:#142038!important/);
  assert.match(ui, /\.prime-premium-coming-soon\{[^}]*opacity:1!important/);
  assert.match(ui, /\.prime-premium-coming-soon\{[^}]*backdrop-filter:none!important/);
});

test("Coming Soon popup matches the solid home announcement card palette", () => {
  assert.match(ui, /prime-premium-notice,\\.prime-premium-blocked-card\\{[^}]*background:#142038/);
  assert.match(ui, /prime-premium-notice-backdrop\\{[^}]*background:#070D1C/);
  assert.match(ui, /backdrop-filter:none;-webkit-backdrop-filter:none/);
});
