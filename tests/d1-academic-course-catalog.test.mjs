import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const read = path => readFile(new URL(path, import.meta.url), "utf8");

test("student academic catalogue authenticates with the new Auth project and reads course identity from D1", async () => {
  const handler = await read("../src/handlers/academic-courses.mjs");
  assert.match(handler, /ndwoatgzmrsvedvgbrpe\.supabase\.co/);
  assert.match(handler, /sb_publishable_CF7z0HbJPd4I6xdNloCuXQ_LM4nAd5y/);
  assert.match(handler, /env\.DB\.prepare/);
  assert.match(handler, /FROM courses c LEFT JOIN institutions i/);
  assert.match(handler, /WHERE c\.id=\? AND LOWER\(COALESCE\(c\.status,'inactive'\)\) NOT IN \('archived','deleted','rejected'\)/);
  assert.doesNotMatch(handler, /loadStudentProfile|student_profiles/);
  assert.match(handler, /eligibleCourseIds/);
  assert.match(handler, /Course visibility is independent of student profile completion/);
  assert.match(handler, /return new Set\(courseIds\.map\(String\)\)/);
  assert.match(handler, /source: "d1\+turso"/);
  assert.match(handler, /async function d1All\(env, sql, args = \[\]\)/);
  assert.match(handler, /const courseRows = await d1All\(env/);
  assert.match(handler, /const allRows = await d1All\(env/);
  assert.match(handler, /function metadataOfferingLevels\(row\)/);
  assert.match(handler, /metadata\.offering_levels/);
  assert.match(handler, /offering_levels: \[\.\.\.new Set\(\[\.\.\.\(offeringLevels\.get\(id\) \|\| \[\]\), \.\.\.metadataOfferingLevels\(row\)\]\)\]/);
  assert.doesNotMatch(handler, /String\(row\.course_code\)\.match/);
  assert.doesNotMatch(handler, /SUPABASE_URL \|\|/);
});

test("academic topic lookups verify the course in D1 and load published topics from Turso", async () => {
  const handler = await read("../src/handlers/academic-courses.mjs");
  assert.match(handler, /FROM course_topics t LEFT JOIN eligible_questions eq[\s\S]*?t\.status='published'/);
  assert.match(handler, /questionCounts/);
  assert.match(handler, /topicCounts/);
  assert.match(handler, /practice_ready: row\.status === "active" && questionCount > 0/);
  assert.match(handler, /Practice and Mock Exams/);
});

test("Practice consumes the authenticated Worker course catalogue and does not query Supabase data tables", async () => {
  const practice = await read("../practice.html");
  assert.match(practice, /fetchAcademicApi\(["']\/api\/academic-courses/);
  assert.doesNotMatch(practice, /sb\.from\(/);
  assert.doesNotMatch(practice, /sb\.rpc\(/);
  assert.match(practice, /unavailable: c\.unavailable === true/);
  assert.ok(practice.includes("courses-d1-v1"));
  assert.ok(!practice.includes("courses-turso-v1"));
});
