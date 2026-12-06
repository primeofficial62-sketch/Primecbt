import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const profile = await readFile(new URL("../profile.html", import.meta.url), "utf8");

test("Profile shell cannot shrink into a split-width page", () => {
  assert.match(profile, /AUTHORITATIVE PROFILE SHELL/);
  assert.match(profile, /body\s*\{[^}]*display:\s*block\s*!important/s);
  assert.match(profile, /\.app\s*\{[^}]*width:\s*100%\s*!important/s);
  assert.match(profile, /\.app\s*\{[^}]*min-width:\s*0\s*!important/s);
});

test("Profile content always uses one full-width column", () => {
  assert.match(profile, /main\.content,[\s\S]*?grid-template-columns:\s*minmax\(0,\s*1fr\)\s*!important/);
  assert.match(profile, /\.content\s*>\s*\*,[\s\S]*?grid-column:\s*1\s*\/\s*-1\s*!important/);
});

test("Profile academic fields may reflow without narrowing the page shell", () => {
  assert.match(profile, /\.academic-grid\s*\{[^}]*grid-template-columns:\s*minmax\(0,\s*1fr\)\s*!important/s);
});
