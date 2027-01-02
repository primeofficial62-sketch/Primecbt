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
  assert.match(script, /unlinked_pending_review_materials===1/);
  assert.match(script, /result\.questions>=450/);
  assert.match(script, /result\.options>=1800/);
  assert.match(script, /result\.question_sets>=7/);
  assert.match(script, /result\.question_set_items>=450/);
  assert.match(script, /result\.phy103_partial_questions===20/);
  assert.match(script, /result\.geo101_partial_questions===19/);
  assert.match(script, /result\.chm101_partial_questions===81/);
  assert.match(script, /result\.partial_draft_sets===3/);
  assert.match(script, /result\.partial_published_questions===0/);
  assert.match(script, /sets\.rows\.length===7/);
  assert.match(script, /"CHM 101":\{count:81,status:"draft"\}/);
  assert.match(script, /"GEO 101":\{count:19,status:"draft"\}/);
  assert.match(script, /"PHY 103":\{count:20,status:"draft"\}/);
  assert.match(script, /R2_PARTIAL_QUESTION_DRAFT_IMPORT_PASSED/);
  assert.match(script, /published_questions===30/);
  assert.match(script, /published_sets===1/);
  assert.match(script, /"ANP 101":\{count:30,status:"published"\}/);
  assert.match(script, /"PRM 263":\{count:100,status:"draft"\}/);
});


test("Turso content verification checks topic, question, option and set relationships", async () => {
  const script = await readFile(new URL("../scripts/verify-turso-content-imports.mjs", import.meta.url), "utf8");
  for (const key of [
    "orphan_questions",
    "invalid_multiple_choice_questions", "published_unverified_questions",
    "set_item_count_mismatches", "published_set_unpublished_questions"
  ]) assert.ok(script.includes(key), key + " integrity check");
  assert.match(script, /ACADEMIC_CONTENT_INTEGRITY_PASSED/);
  assert.match(script, /const ok=integrityOk&&/);
});


test("Turso audit verifies the R2-imported topic/subtopic drafts and keeps them unpublished", async () => {
  const script = await readFile(new URL("../scripts/verify-turso-content-imports.mjs", import.meta.url), "utf8");
  assert.match(script, /topics:"SELECT COUNT\(\*\) AS n FROM course_topics/);
  assert.match(script, /subtopics:"SELECT COUNT\(\*\) AS n FROM topic_subtopics/);
  assert.match(script, /result\.topics>=43/);
  assert.match(script, /result\.subtopics>=39/);
  assert.match(script, /draft_topics===result\.topics/);
  assert.match(script, /draft_subtopics===result\.subtopics/);
  assert.match(script, /published_topics===0/);
  assert.match(script, /published_subtopics===0/);
  assert.match(script, /malformed_subtopic_titles===0/);
  assert.match(script, /TOPIC_SUBTOPIC_DRAFT_IMPORT_PASSED/);
  assert.doesNotMatch(script, /TOPICS_AND_SUBTOPICS_DEFERRED_BY_USER/);
});


test("Turso audit reports inactive catalogue count from live query results, not stale literals", async () => {
  const script = await readFile(new URL("../scripts/verify-turso-content-imports.mjs", import.meta.url), "utf8");
  assert.match(script, /COURSE_CATALOGUE_INACTIVE_PENDING_REVIEW:\",result\.inactive_funaab_courses/);
  assert.doesNotMatch(script, /COURSE_CATALOGUE_INACTIVE_PENDING_REVIEW: 39/);
});
