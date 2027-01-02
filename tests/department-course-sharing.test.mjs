import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const source = readFileSync(new URL("../course-collection-prompt.js", import.meta.url), "utf8");

test("course selection nudge reads the official D1 course catalogue and student profile", () => {
  assert.match(source, /api\('\/api\/student-profile'\)/);
  assert.match(source, /api\('\/api\/student-course-selections'\)/);
  assert.doesNotMatch(source, /\.from\(|\.rpc\(/);
});

test("student selections remain account-scoped by the authenticated D1 API", () => {
  assert.match(source, /authorization: 'Bearer ' \+ token/);
  assert.match(source, /selections\.selected/);
  assert.match(source, /window\.location\.href = '\/my-courses\.html'/);
  assert.doesNotMatch(source, /user_id\s*:/);
});

test("D1 course selection nudge is fetched with a fresh cache key", () => {
  const home = readFileSync(new URL("../home.html", import.meta.url), "utf8");
  const worker = readFileSync(new URL("../sw.js", import.meta.url), "utf8");
  assert.match(home, /course-collection-prompt\.js\?v=20270102-d1-course-selection-nudge/);
  assert.match(worker, /v132-cbt-navigation-resilience-20261228/);
});
