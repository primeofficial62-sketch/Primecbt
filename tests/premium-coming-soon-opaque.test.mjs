import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const ui = readFileSync(new URL("../premium-launch-ui.js", import.meta.url), "utf8");

test("locked Premium coming-soon cards use a fully opaque navy surface", () => {
  assert.match(ui, /\.prime-premium-coming-soon\{[^}]*background:#10192B!important/);
  assert.match(ui, /\.prime-premium-coming-soon\{[^}]*background-color:#10192B!important/);
  assert.match(ui, /\.prime-premium-coming-soon\{[^}]*opacity:1!important/);
  assert.match(ui, /\.prime-premium-coming-soon\{[^}]*backdrop-filter:none!important/);
});
