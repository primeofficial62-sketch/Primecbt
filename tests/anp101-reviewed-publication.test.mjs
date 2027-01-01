import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
const read = path => readFile(new URL(path, import.meta.url), "utf8");

test("ANP 101 publication is guarded by official course, programme and level evidence", async () => {
  const script = await read("../scripts/approve-anp101-reviewed-practice-pack.mjs");
  assert.match(script, /officialSynopsisUrl/);
  assert.match(script, /officialDepartmentUrl/);
  assert.match(script, /officialCollegeUrl/);
  assert.match(script, /slug='animal-physiology'/);
  assert.match(script, /level_code='100'/);
  assert.match(script, /programme_verified:true/);
  assert.match(script, /department_verified:true/);
  assert.match(script, /ANP 101 academic review failed/);
});

test("ANP 101 publication requires a clean 30-question bank and never labels it an official past paper", async () => {
  const script = await read("../scripts/approve-anp101-reviewed-practice-pack.mjs");
  assert.match(script, /Number\(set\.question_count\)!==30/);
  assert.match(script, /questions\.length!==30/);
  assert.match(script, /options\.length!==4/);
  assert.match(script, /official_past_paper:false/);
  assert.match(script, /status='published'/);
  assert.match(script, /ANP101_OFFICIAL_PAST_PAPER_CLAIM: false/);
});

test("practice access does not depend on optional student profile completion", async () => {
  const academic = await read("../src/handlers/academic-courses.mjs");
  const practice = await read("../src/handlers/practice-questions.mjs");
  assert.doesNotMatch(academic, /loadStudentProfile|student_profiles/);
  assert.match(academic, /eligibleCourseIds/);
  assert.match(academic, /Course visibility is independent of student profile completion/);
  assert.match(academic, /return new Set\(courseIds\.map\(String\)\)/);
  assert.match(practice, /Learning access must not depend on optional academic-profile completion/);
  assert.doesNotMatch(practice, /Complete an active student profile before starting Practice/);
  assert.doesNotMatch(practice, /This course is not offered to your registered programme and academic level/);
});
