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

test('profile page renders role-aware academic identity without duplicating progress stats', () => {
  assert.match(profile, /id="academicDetails"/);
  assert.match(profile, /function renderAcademicInfo\(p\)/);
  assert.match(profile, /primaryRole !== 'student'/);
  assert.match(profile, /Student ID/);
  assert.match(profile, /Staff ID/);
  assert.doesNotMatch(profile, /id="profileStats"/);
});

test('profile layout uses one mobile column and a constrained desktop grid', () => {
  assert.match(profile, /grid-template-columns: minmax\(0, 1fr\)/);
  assert.match(profile, /@media\(min-width:900px\)/);
  assert.match(profile, /max-width:72rem/);
});
