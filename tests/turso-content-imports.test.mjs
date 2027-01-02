import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
test("Turso content audit reflects the verified ANP 101 release and current R2 mappings", async () => {
  const script = await readFile(new URL("../scripts/verify-turso-content-imports.mjs", import.meta.url), "utf8");
  const courseImport = await readFile(new URL("../scripts/import-r2-evidenced-funaab-courses.mjs", import.meta.url), "utf8");
  for (const code of ["CHM 104", "FIS 201", "FWM 201", "WMA 201", "WMA 202"]) assert.ok(courseImport.includes(`code:"${code}"`), `${code} must remain in the evidence-backed catalogue`);
  assert.doesNotMatch(courseImport, /levelMatch|offering_levels:levelCode/);
  assert.match(script, /funaab_courses===174/);
  assert.match(script, /active_funaab_courses===1/);
  assert.match(script, /inactive_funaab_courses===173/);
  assert.match(script, /programmes===58/);
  assert.match(script, /course_offerings===39/);
  assert.match(script, /inactive_course_offerings===26/);
  assert.match(script, /programme_unrestricted_offerings===0/);
  assert.match(script, /offeringScopeOk/);
  assert.match(script, /anp101_bagric_offerings===13/);
  assert.match(script, /linked_materials===109/);
  assert.match(script, /questions===330/);
  assert.match(script, /published_questions===30/);
  assert.match(script, /published_sets===1/);
  assert.match(script, /"ANP 101":\{count:30,status:"published"\}/);
  assert.match(script, /"PRM 263":\{count:100,status:"draft"\}/);
});


test("Turso content verification checks topic, question, option and set relationships", async () => {
  const script = await readFile(new URL("../scripts/verify-turso-content-imports.mjs", import.meta.url), "utf8");
  for (const key of [
    "orphan_topics", "orphan_subtopics", "orphan_questions",
    "invalid_multiple_choice_questions", "published_unverified_questions",
    "set_item_count_mismatches", "published_set_unpublished_questions"
  ]) assert.ok(script.includes(key), key + " integrity check");
  assert.match(script, /ACADEMIC_CONTENT_INTEGRITY_PASSED/);
  assert.match(script, /const ok=integrityOk&&/);
});


test("Turso audit uses the live catalogue baseline and blocks missing topic coverage", async () => {
  const script = await readFile(new URL("../scripts/verify-turso-content-imports.mjs", import.meta.url), "utf8");
  assert.match(script, /funaab_courses===174/);
  assert.match(script, /inactive_funaab_courses===173/);
  assert.match(script, /linked_materials===109/);
  assert.match(script, /active_courses_without_published_topics/);
  assert.match(script, /TOPIC_COVERAGE_PASSED/);
});


test("Turso audit reports inactive catalogue count from live query results, not stale literals", async () => {
  const script = await readFile(new URL("../scripts/verify-turso-content-imports.mjs", import.meta.url), "utf8");
  assert.match(script, /COURSE_CATALOGUE_INACTIVE_PENDING_REVIEW:\",result\.inactive_funaab_courses/);
  assert.doesNotMatch(script, /COURSE_CATALOGUE_INACTIVE_PENDING_REVIEW: 39/);
});
