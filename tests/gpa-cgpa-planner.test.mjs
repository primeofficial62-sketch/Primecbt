import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const page = await readFile(new URL('../gpa-cgpa-planner.html', import.meta.url), 'utf8');
const profile = await readFile(new URL('../profile.html', import.meta.url), 'utf8');

test('GPA and CGPA planner is linked from the student profile', () => {
  assert.match(profile, /href="gpa-cgpa-planner\.html"/);
  assert.match(profile, /GPA &amp; CGPA Planner/);
});

test('GPA planner requires the central Premium entitlement before showing tools', () => {
  assert.match(page, /prime_premium_feature_allowed/);
  assert.match(page, /p_feature_key:'gpa_cgpa_planner'/);
  assert.match(page, /if\(allowed!==true\)/);
  assert.match(page, /id="locked"/);
});

test('GPA calculations are credit-unit weighted and CGPA covers all saved semesters', () => {
  assert.match(page, /const points=list\.reduce\(\(n,r\)=>n\+r\.units\*r\.points,0\)/);
  assert.match(page, /const current=weighted\(selected\),overall=weighted\(rows\)/);
  assert.match(page, /const gradePoints=\(grade\)/);
});

test('planner data is scoped to the signed-in user and saved locally without changing CBT results', () => {
  assert.match(page, /const KEY='prime-gpa-cgpa-v1:'/);
  assert.match(page, /KEY\+user\.id/);
  assert.match(page, /localStorage\.setItem\(key\(\)/);
  assert.doesNotMatch(page, /from\(['"]cbt_results['"]\)/);
});
