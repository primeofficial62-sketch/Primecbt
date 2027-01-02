import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const adminPage = fs.readFileSync(new URL("../admin/admin.html", import.meta.url), "utf8");

test("Admin API Keys panel distinguishes invalid provider keys and displays safe diagnostics", () => {
  const start = adminPage.indexOf("id: 'apikeys'");
  const end = adminPage.indexOf("\n  });", start);
  assert.ok(start >= 0 && end > start, "API Keys section should exist");
  const block = adminPage.slice(start, end);
  assert.match(block, /r\.last_error/);
  assert.match(block, /Invalid key — replace it/);
  assert.match(block, /lastError\.replace/);
  assert.match(block, /r\.key \|\| ''\)\.slice\(-4\)/);
});
