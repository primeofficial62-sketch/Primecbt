import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const [handler, setup, exam, worker] = await Promise.all([
  readFile(new URL('../src/handlers/practice-questions.mjs', import.meta.url), 'utf8'),
  readFile(new URL('../practice-setup.html', import.meta.url), 'utf8'),
  readFile(new URL('../cbt.html', import.meta.url), 'utf8'),
  readFile(new URL('../src/index.mjs', import.meta.url), 'utf8')
]);

test('D1 owns Practice plan entitlements and Basic is capped at ten questions', () => {
  assert.match(handler, /FROM subscriptions WHERE auth_user_id=\?1 AND status='active'/);
  assert.match(handler, /premium_unlimited_users/);
  assert.match(handler, /access\.tier==="basic"&&!access\.unlimited\?10/);
  assert.match(handler, /Math\.min\(500,Number\(body\.limit\)\|\|50\)/);
  assert.match(handler, /plan_tier:access\.tier/);
});

test('Pro and Elite sessions may request up to 500 questions while Basic remains server-limited', () => {
  assert.match(handler, /const requested=access\.tier==="basic"&&!access\.unlimited\?10:Math\.max\(1,Math\.min\(500/);
  assert.match(handler, /A maximum of 500 exact question IDs can be requested/);
  assert.match(exam, /Math\.min\(500, Math\.max\(1, Number\(wantCount\) \|\| 10\)\)/);
});

test('Mock Exam is a supported Worker session mode without a client-side Premium database lookup', () => {
  assert.match(handler, /body\.mode==="mock"\?"mock":"practice"/);
  assert.match(handler, /exam_mode/);
  assert.doesNotMatch(setup, /premium_access_status|db\.rpc\(|sb\.rpc\(/);
  assert.match(worker, /\/api\/practice-questions/);
});

test('Practice identity is checked through the new Auth project and student entitlements through D1', () => {
  assert.match(handler, /ndwoatgzmrsvedvgbrpe\.supabase\.co/);
  assert.match(handler, /env\.DB/);
  assert.match(handler, /Learning access must not depend on optional academic-profile completion/);
  assert.doesNotMatch(handler, /Complete an active student profile before starting Practice/);
  assert.match(handler, /subscriptions/);
  assert.doesNotMatch(handler, /ibuqvaqlkpcqqreybiec/);
});

test('Question feedback and final scoring remain server-side', () => {
  assert.match(handler, /async function answerAttempt/);
  assert.match(handler, /correct_index:question\.correct_index/);
  assert.match(handler, /async function submitAttempt/);
  assert.match(handler, /permanent_exam_attempt_answers/);
});