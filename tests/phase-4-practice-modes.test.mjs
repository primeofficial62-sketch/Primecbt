import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const [setup, exam, handler] = await Promise.all([
  readFile(new URL('../practice-setup.html', import.meta.url), 'utf8'),
  readFile(new URL('../cbt.html', import.meta.url), 'utf8'),
  readFile(new URL('../src/handlers/practice-questions.mjs', import.meta.url), 'utf8')
]);

test('Topic, Weak Topics and Past Questions fail closed until their D1/Turso services are connected', () => {
  assert.match(setup, /\['topic', 'weak', 'past'\]\.includes\(state\.kind\)/);
  assert.match(setup, /This practice mode is being connected/);
  assert.match(setup, /Back to Practice/);
  assert.doesNotMatch(setup, /db\.rpc\(|sb\.rpc\(/);
});

test('Practice and Mock Exam sessions use the authenticated Worker service', () => {
  assert.match(exam, /fetchAcademicApi\('\/api\/practice-questions'/);
  assert.match(exam, /body\.action = 'start'/);
  assert.match(exam, /body\.action = 'answer'/);
  assert.match(exam, /body\.action = 'submit'/);
  assert.match(handler, /body\.action==="start"/);
  assert.match(handler, /body\.action==="answer"/);
  assert.match(handler, /body\.action==="submit"/);
});

test('Worker question selection stays course-scoped and exact-ID requests fail closed', () => {
  assert.match(handler, /q\.course_id=\?/);
  assert.match(handler, /requested\.some\(id => !eligibleById\.has\(id\)\)/);
  assert.match(handler, /if \(requested\.length && questions\.length !== requested\.length\) return \[\]/);
  assert.match(handler, /q\.status='published'/);
  assert.match(handler, /qs\.status='published'/);
});

test('Weak and Topic modes cannot silently fall back to an unrelated course bank', () => {
  assert.match(setup, /This practice mode is being connected/);
  assert.match(handler, /Exact-ID modes fail closed/);
  assert.match(handler, /return \[\]/);
});