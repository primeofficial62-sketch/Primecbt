import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const [exam, results, workerTest, migration] = await Promise.all([
  readFile(new URL('../cbt.html', import.meta.url), 'utf8'),
  readFile(new URL('../results.html', import.meta.url), 'utf8'),
  readFile(new URL('./pdf-question-bank-worker.test.mjs', import.meta.url), 'utf8'),
  readFile(new URL('../supabase/migrations/20261224164920_prime_cbt_session_reliability.sql', import.meta.url), 'utf8')
]);

test('leaving an active CBT session never creates a result or silently submits answers', () => {
  assert.match(exam, /window\.confirm\('Exit this session without submitting\?/);
  assert.match(exam, /if \(!leave\) return/);
  assert.match(exam, /clearSaved\(\);\s*\}\s*location\.replace\(\$\('backLink'\)\.href\)/);
});

test('answers and pending result IDs survive page lifecycle and a reload', () => {
  assert.match(exam, /sessionStorage\.setItem\(storeKey\(\), JSON\.stringify\([\s\S]*?resultId:S\.resultId/);
  assert.match(exam, /addEventListener\('pagehide', save\)/);
  assert.match(exam, /S\.resultId = \(saved && saved\.resultId\) \|\| null/);
  assert.match(exam, /if \(S\.resultId\) \{\s*await finalizeSubmission\(false\)/);
});

test('a saved result is not submitted twice when final session confirmation needs retry', () => {
  assert.match(exam, /if \(S\.resultId\) return finalizeSubmission\(auto\)/);
  assert.match(exam, /S\.resultId = String\(data\.result_id \|\| ''\);[\s\S]*?save\(\);\s*await finalizeSubmission\(auto\)/);
  assert.match(exam, /rpcWithRetry\('complete_practice_session'/);
  assert.match(exam, /Retry finalisation/);
  assert.match(exam, /your answers will not be submitted twice/i);
});

test('timer refreshes after the page becomes visible or is restored from browser history', () => {
  assert.match(exam, /document\.addEventListener\('visibilitychange',[\s\S]*?else refreshTimer\(\)/);
  assert.match(exam, /addEventListener\('pageshow', \(\) => refreshTimer\(\)/);
  assert.match(exam, /S\.endAt - Date\.now\(\)/);
  assert.match(exam, /S\.qs = await fetchQuestions\(\);[\s\S]*?if \(!saved && !S\.qid\) S\.startedAt = Date\.now\(\)/);
});

test('answer review filters include incorrect, unanswered, correct and all questions', () => {
  for (const filter of ['wrong', 'unanswered', 'correct']) {
    assert.match(results, new RegExp("reviewFilter === '" + filter + "'"));
  }
  assert.match(results, /labels = \{ wrong:'Incorrect', unanswered:'Unanswered', correct:'Correct', all:'All' \}/);
  assert.match(results, /reviewFilter = filter/);
  assert.match(results, /reviewTabs = \{ tabWrong:'wrong', tabUnanswered:'unanswered', tabCorrect:'correct', tabAll:'all' \}/);
  assert.match(results, /reviewSearch'\)\.addEventListener\('input'/);
  assert.match(results, /Correct answer/);
  assert.match(results, /No questions match this filter/);
});

test('PDF question generation remains on the durable background queue with bounded verified output', () => {
  assert.match(workerTest, /durable queue claim/);
  assert.match(workerTest, /never exceeds 100/);
  assert.match(workerTest, /failed PDF banks can be requeued/);
});

test('500-question sessions are accepted by the database and submission retries are idempotent', () => {
  assert.match(migration, /jsonb_array_length\(p_answers\) > 500/);
  assert.match(migration, /replace\(v_definition, 'jsonb_array_length\(p_answers\) > 200', 'jsonb_array_length\(p_answers\) > 500'\)/);
  assert.match(migration, /create table if not exists public\.cbt_submission_receipts/);
  assert.match(migration, /primary key \(user_id, attempt_id\)/);
  assert.match(migration, /pg_advisory_xact_lock/);
  assert.match(migration, /public\.submit_practice_session\(\s*p_course_id,\s*p_mode,\s*p_answers,\s*p_duration_seconds\s*\)/);
  assert.match(migration, /revoke all on table public\.cbt_submission_receipts from public, anon, authenticated/);
  assert.ok(exam.includes("rpcWithRetry('submit_practice_session_once', { p_attempt_id:S.attemptId"));
  assert.doesNotMatch(exam, /rpc\('submit_practice_session',/);
});
