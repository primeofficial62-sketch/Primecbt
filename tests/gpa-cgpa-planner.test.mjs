import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const page = await readFile(new URL('../gpa-cgpa-planner.html', import.meta.url), 'utf8');
const profile = await readFile(new URL('../profile.html', import.meta.url), 'utf8');

test('GPA and CGPA planner remains available without adding an extra profile menu row', () => {
  assert.match(page, /GPA &amp; CGPA Planner/);
  assert.doesNotMatch(profile, /gpa-cgpa-planner\.html/);
});

test('GPA and CGPA records sync to the signed-in account and opening the page does not consume a trial', () => {
  assert.ok(page.includes('gpa_cgpa_planner_data'));
  assert.ok(page.includes(".upsert(payload,{onConflict:'user_id'})"));
  assert.ok(page.includes('Your planner is synced across devices'));
  const init = page.slice(page.indexOf('async function init()'), page.indexOf('function refreshGradeOptions'));
  assert.doesNotMatch(init, /prime_consume_premium_usage/);
  assert.match(page, /async function consumePlannerAction/);
});
