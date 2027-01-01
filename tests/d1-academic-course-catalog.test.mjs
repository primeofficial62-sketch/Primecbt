import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const read = path => readFile(new URL(path, import.meta.url), "utf8");

test("student academic catalogue authenticates with the new Auth project and reads course identity from Turso", async () => {
  const handler = await read("../src/handlers/academic-courses.mjs");
  assert.match(handler, /ndwoatgzmrsvedvgbrpe\\.supabase\\.co/);
  assert.match(handler, /sb_publishable_CF7z0HbJPd4I6xdNloCuXQ_LM4nAd5y/);
  assert.match(handler, /@libsql\\/client\\/web/);
  assert.match(handler, /FROM courses c JOIN institutions i/);
  assert.match(handler, /source: "turso"/);
  assert.doesNotMatch(handler, /env\\.DB\\.prepare/);
});

test("academic topic lookups verify the course in Turso and load published topics", async () => {
  const handler = await read("../src/handlers/academic-courses.mjs");
  assert.match(handler, /FROM courses c JOIN institutions i WHERE c\\.id=\\?/);
  assert.match(handler, /FROM course_topics WHERE course_id=\\? AND status='published'/);
  assert.match(handler, /question_set_items qi/);
  assert.match(handler, /qs\\.status='published'/);
});

test("Practice consumes the authenticated Worker course catalogue and does not query Supabase data tables", async () => {
  const practice = await read("../practice.html");
  assert.match(practice, /fetchAcademicApi\('\/api\/academic-courses'/);
  assert.doesNotMatch(practice, /sb\.from\(/);
  assert.doesNotMatch(practice, /sb\.rpc\(/);
  assert.match(practice, /unavailable: c\.unavailable === true/);
  assert.ok(practice.includes("courses-d1-v1"));
  assert.ok(!practice.includes("courses-turso-v1"));
});
