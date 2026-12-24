import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const account = readFileSync(new URL('../account.html', import.meta.url), 'utf8');
const profile = readFileSync(new URL('../profile.html', import.meta.url), 'utf8');

test('account profile renderer does not reference removed password UI', () => {
  assert.doesNotMatch(account, /el\.pwUser/);
  assert.match(account, /function resolveAvatarUrl\(value\)/);
  assert.match(account, /resolveAvatarUrl\(p\.avatar_url \|\| p\.avatar\)/);
});

test('profile page has one balanced app wrapper and shared navigation only', () => {
  const markup = profile.split('<script')[0];
  const openDivs = (markup.match(/<div\b/gi) || []).length;
  const closeDivs = (markup.match(/<\/div\s*>/gi) || []).length;
  assert.equal(openDivs, closeDivs, 'profile page div wrappers should be balanced');
  assert.match(profile, /Shared navigation is injected once by nav\.js/);
  assert.doesNotMatch(profile, /\.bottom-nav\{display:none!important\}/);
});

test('student profile renders the compact academic summary and routes staff elsewhere', () => {
  assert.match(profile, /id="academicUniversity"/);
  assert.match(profile, /id="academicDeptLevel"/);
  assert.match(profile, /id="courseCount"/);
  assert.match(profile, /function renderAcademicInfo\(p\)/);
  assert.match(profile, /primaryRole !== 'student'/);
  assert.match(profile, /staff-profile\.html/);
  assert.match(profile, /student_department_courses/);
  assert.doesNotMatch(profile, /id="profileStats"/);
});

test('profile layout uses one mobile column and a constrained desktop grid', () => {
  assert.match(profile, /grid-template-columns: minmax\(0, 1fr\)/);
  assert.match(profile, /@media\(min-width:900px\)/);
  assert.match(profile, /max-width:72rem/);
});


test('profile secondary pages return to the correct profile and staff workspace exposes its profile', () => {
  const account = readFileSync(new URL('../account.html', import.meta.url), 'utf8');
  const courses = readFileSync(new URL('../my-courses.html', import.meta.url), 'utf8');
  const staffDashboard = readFileSync(new URL('../staff-dashboard.html', import.meta.url), 'utf8');
  assert.match(account, /location\.href = 'profile\.html'/);
  assert.match(courses, /href="profile\.html" aria-label="Back to profile"/);
  assert.match(staffDashboard, /href="staff-profile\.html"/);
});
