import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const [practice, setup, exam, results, handler, resultHandler] = await Promise.all([
  readFile(new URL('../practice.html', import.meta.url), 'utf8'),
  readFile(new URL('../practice-setup.html', import.meta.url), 'utf8'),
  readFile(new URL('../cbt.html', import.meta.url), 'utf8'),
  readFile(new URL('../results.html', import.meta.url), 'utf8'),
  readFile(new URL('../src/handlers/practice-questions.mjs', import.meta.url), 'utf8'),
  readFile(new URL('../src/handlers/practice-results.mjs', import.meta.url), 'utf8')
]);

test('Practice starts with six academic levels and renders level-specific course counts', () => {
  assert.match(practice, /const levels = \[100,\s*200,\s*300,\s*400,\s*500,\s*600\]/);
  assert.match(practice, /data-level="100"/);
  assert.match(practice, /data-level="600"/);
  assert.match(practice, /groupByCode\(catalogueCourses\.filter\(c => courseLevels\(c\)\.includes\(level\)\)\)/);
});

test('Level → courses → course navigation preserves course ID and selected level', () => {
  assert.match(practice, /pushPracticeRoute\('courses', level, null, 'levels'\)/);
  assert.match(practice, /pushPracticeRoute\('course', selectedLevelView, courseId, 'courses'\)/);
  assert.match(practice, /window\.addEventListener\('popstate', restorePracticeRoute\)/);
  assert.match(practice, /practice-setup\.html\?courseId=/);
});

test('Setup authenticates with shared Auth and reads course/topic metadata from the Worker', () => {
  assert.match(setup, /window\.PrimeAuth\.client/);
  assert.match(setup, /db\.auth\.getSession\(\)/);
  assert.match(setup, /fetchAcademicApi\('\/api\/academic-courses\?course_id=/);
  assert.doesNotMatch(setup, /db\.from\(|db\.rpc\(|sb\.from\(|sb\.rpc\(/);
});

test('Topic, Weak and Past modes use authenticated D1/Turso Worker services', () => {
  assert.match(setup, /loadExactModeQuestions/);
  assert.match(setup, /refreshPast/);
  assert.match(setup, /startPastPaper/);
  assert.match(setup, /query\.set\('topic_id', topicKeyParam\)/);
  assert.match(handler, /permanent_exam_attempt_answers/);
  assert.match(handler, /set_type='past_questions' AND status='published'/);
  assert.doesNotMatch(setup, /db\.rpc\(|sb\.rpc\(/);
});

test('CBT creates, answers and submits sessions through the Worker API', () => {
  assert.match(exam, /fetchAcademicApi\('\/api\/practice-questions'/);
  assert.match(exam, /body\.action = 'start'/);
  assert.match(exam, /body\.action = 'answer'/);
  assert.match(exam, /body\.action = 'submit'/);
  assert.match(handler, /body\.action==="start"/);
  assert.match(handler, /body\.action==="save_answer"/);
  assert.match(handler, /body\.action==="submit"/);
});

test('Basic sessions are capped at ten on the server; paid sessions are bounded at 500', () => {
  assert.match(handler, /access\.tier==="basic"&&!access\.unlimited\?10/);
  assert.match(handler, /Math\.min\(500,Number\(body\.limit\)\|\|50\)/);
  assert.match(handler, /const requested=access\.tier==="basic"&&!access\.unlimited\?10/);
});

test('Live examination state is synchronized by Durable Objects and permanent results by D1', () => {
  assert.match(handler, /env\.PRIME_CBT/);
  assert.match(handler, /\/session\/start/);
  assert.match(handler, /\/session\/answer/);
  assert.match(handler, /\/session\/lock-submission/);
  assert.match(handler, /permanent_exam_attempts/);
  assert.match(handler, /permanent_exam_attempt_answers/);
});

test('Question payloads never expose answer keys before answer feedback', () => {
  const start = handler.indexOf('function publicQuestion');
  const end = handler.indexOf('async function startAttempt', start);
  const publicBlock = handler.slice(start, end);
  assert.match(publicBlock, /options:q\.options\.map/);
  assert.doesNotMatch(publicBlock, /correct_index|correct_answer|explanation/);
});

test('Results load the authenticated student-owned permanent result through the Worker', () => {
  assert.match(results, /\/api\/practice-results\?result_id=/);
  assert.match(results, /authorization:'Bearer '/);
  assert.match(resultHandler, /WHERE id=\?1 AND auth_user_id=\?2 AND status='submitted'/);
  assert.match(resultHandler, /permanent_exam_attempt_answers/);
  assert.doesNotMatch(results, /get_practice_result|db\.rpc\(/);
});

test('Timed sessions use a deadline and submit automatically at expiry', () => {
  assert.match(exam, /S\.endAt = Date\.now\(\) \+ totalSecs\(\) \* 1000/);
  assert.match(exam, /if \(left <= 0 && !S\.submitting && !S\.done\)[\s\S]*?submit\(true\)/);
});