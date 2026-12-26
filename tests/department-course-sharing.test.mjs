import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const source = readFileSync(new URL("../course-collection-prompt.js", import.meta.url), "utf8");

test("department course discovery is shared across levels but scoped to institution and department", () => {
  assert.match(source, /const catalogueQuery = \(\) => db\.from\('department_courses'\)[\s\S]*?\.in\('institution_key', keys\.institutions\)[\s\S]*?\.in\('department_key', keys\.departments\)/);
  const query = source.slice(source.indexOf("const catalogueQuery"), source.indexOf("function deferForVisit"));
  assert.doesNotMatch(query, /level_key/);
});

test("students' personal course selections remain scoped to their own account", () => {
  assert.match(source, /from\('student_department_courses'\)[\s\S]*?\.eq\('user_id', user\.id\)/);
  assert.match(source, /const selections = \[\.\.\.courseIds\]\.map\(\(course_id\) => \(\{ user_id: user\.id, course_id \}\)\)/);
});
