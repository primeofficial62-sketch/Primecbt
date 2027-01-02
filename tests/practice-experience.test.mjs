import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const [practice, setup, exam, handler, durableObject, migration] = await Promise.all([
  readFile(new URL('../practice.html', import.meta.url), 'utf8'),
  readFile(new URL('../practice-setup.html', import.meta.url), 'utf8'),
  readFile(new URL('../cbt.html', import.meta.url), 'utf8'),
  readFile(new URL('../src/handlers/practice-questions.mjs', import.meta.url), 'utf8'),
  readFile(new URL('../src/durable-objects/prime-cbt.mjs', import.meta.url), 'utf8'),
  readFile(new URL('../migrations/0019_exam_attempts_and_permanent_results.sql', import.meta.url), 'utf8')
]);

test('Practice catalogue uses the six academic levels and reversible level/course navigation', () => {
  assert.match(practice, /const levels = \[100,\s*200,\s*300,\s*400,\s*500,\s*600\]/);
  assert.match(practice, /pushPracticeRoute\('courses'/);
  assert.match(practice, /pushPracticeRoute\('course'/);
  assert.match(practice, /restorePracticeRoute/);
  assert.match(practice, /function courseLevels\(course\)/);
  assert.doesNotMatch(practice, /String\(course\.code \|\| course\.title \|\| ''\)\.match/);
  assert.match(practice, /courseLevels\(c\)\.includes\(level\)/);
});

test('Practice setup loads the selected course from the authenticated D1/Turso Worker API', () => {
  assert.match(setup, /window\.PrimeAuth\.client/);
  assert.match(setup, /fetchAcademicApi\('\/api\/academic-courses\?course_id=/);
  assert.match(setup, /state\.tursoTopics/);
  assert.doesNotMatch(setup, /sb\.from\(|sb\.rpc\(|db\.from\(|db\.rpc\(/);
});

test('Basic has a ten-question server-enforced ceiling and paid tiers have a 500-question ceiling', () => {
  assert.match(handler, /access\.tier==="basic"&&!access\.unlimited\?10/);
  assert.match(handler, /Math\.min\(500,Number\(body\.limit\)\|\|50\)/);
  assert.match(handler, /A maximum of 500 exact question IDs can be requested/);
});

test('Practice and Mock Exam use the Worker API rather than Supabase database RPCs', () => {
  assert.match(exam, /fetchAcademicApi\('\/api\/practice-questions'/);
  assert.match(exam, /body\.action = 'start'/);
  assert.match(exam, /body\.action = 'answer'/);
  assert.match(exam, /body\.action = 'submit'/);
  assert.doesNotMatch(exam, /db\.rpc\(|sb\.rpc\(|db\.from\(/);
});

test('Live sessions use Durable Objects and permanent results use D1', () => {
  assert.match(handler, /env\.PRIME_CBT/);
  assert.match(handler, /\/session\/start/);
  assert.match(handler, /\/session\/navigate/);
  assert.match(handler, /\/session\/lock-submission/);
  assert.match(migration, /permanent_exam_attempts/);
  assert.match(migration, /permanent_exam_attempt_answers/);
  assert.match(durableObject, /answers_json TEXT NOT NULL/);
  assert.match(durableObject, /current_position INTEGER NOT NULL/);
});

test('Student identity is verified by the new Auth project and not the retired project', () => {
  assert.match(handler, /ndwoatgzmrsvedvgbrpe\.supabase\.co/);
  assert.match(handler, /env\.DB/);
  assert.match(handler, /env\.TURSO_DATABASE_URL/);
  assert.doesNotMatch(handler, /ibuqvaqlkpcqqreybiec/);
});

test('Exact topic/material question IDs are course-scoped and never replaced by unrelated questions', () => {
  assert.match(handler, /q\.course_id=\?/);
  assert.match(handler, /requested\.some\(id => !eligibleById\.has\(id\)\)/);
  assert.match(handler, /if \(requested\.length && questions\.length !== requested\.length\) return \[\]/);
});

test("CBT flushes offline answer queue before locking the live Durable Object for submission", async () => {
  const page = await readFile(new URL("../cbt.html", import.meta.url), "utf8");
  const submit = page.slice(page.indexOf("async function submit(auto)"), page.indexOf("addEventListener('online'"));
  assert.ok(submit.indexOf("await syncPendingLocalAnswers()") >= 0);
  assert.ok(submit.indexOf("await syncPendingLocalAnswers()") < submit.indexOf("rpcWithRetry('submit_practice_session_once'"));
  assert.match(submit, /Some answers are still waiting to sync/);
});
