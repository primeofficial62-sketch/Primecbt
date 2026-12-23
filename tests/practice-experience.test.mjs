import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const [setup, exam, accessMigration, sessionMigration] = await Promise.all([
  readFile(new URL('../practice-setup.html', import.meta.url), 'utf8'),
  readFile(new URL('../cbt.html', import.meta.url), 'utf8'),
  readFile(new URL('../supabase/migrations/20261217100000_prime_practice_free_unlimited_for_all.sql', import.meta.url), 'utf8'),
  readFile(new URL('../supabase/migrations/20261216070239_prime_basic_session_concurrency.sql', import.meta.url), 'utf8')
]);

test('Practice setup and CBT support the same 500-question session ceiling', () => {
  assert.match(setup, /id="practiceQuestionCount"[^>]*max="500"/);
  assert.match(exam, /const limit = Math\.min\(500, wantCount\)/);
  assert.doesNotMatch(exam, /const limit = Math\.min\(200, wantCount\)/);
});

test('all signed-in students receive unlimited practice access without opening anonymous access', () => {
  assert.match(accessMigration, /select auth\.uid\(\) is not null/);
  assert.match(accessMigration, /'unlimited_practice', true/);
  assert.match(accessMigration, /'full_mock_exams', true/);
  assert.match(sessionMigration, /full_access:=public\.prime_full_practice_access\(\)/);
  assert.match(sessionMigration, /if full_access then[\s\S]*?'unlimited',true,'max_questions',null/);
});

test('practice answer feedback retains server-side session ownership checks', () => {
  assert.match(sessionMigration, /where s\.id=p_attempt_id and s\.user_id=v_uid/);
  assert.match(sessionMigration, /A valid practice session is required/);
});
