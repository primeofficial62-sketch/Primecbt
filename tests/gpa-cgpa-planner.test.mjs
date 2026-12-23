import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const page = await readFile(new URL('../gpa-cgpa-planner.html', import.meta.url), 'utf8');
const profile = await readFile(new URL('../profile.html', import.meta.url), 'utf8');

test('GPA and CGPA planner remains available without adding an extra profile menu row', () => {
  assert.match(page, /GPA &amp; CGPA Planner/);
  assert.doesNotMatch(profile, /gpa-cgpa-planner\.html/);
});
