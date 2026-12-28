import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const [practice, setup, exam, accessMigration, sessionMigration, practiceMigration] = await Promise.all([
  readFile(new URL('../practice.html', import.meta.url), 'utf8'),
  readFile(new URL('../practice-setup.html', import.meta.url), 'utf8'),
  readFile(new URL('../cbt.html', import.meta.url), 'utf8'),
  readFile(new URL('../supabase/migrations/20261217100000_prime_practice_free_unlimited_for_all.sql', import.meta.url), 'utf8'),
  readFile(new URL('../supabase/migrations/20261216070239_prime_basic_session_concurrency.sql', import.meta.url), 'utf8'),
  readFile(new URL('../supabase/migrations/20261223173000_prime_practice_unlimited_and_active_question_counts.sql', import.meta.url), 'utf8')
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


test('My Courses and Other Courses remain switchable at every level with saved courses anywhere', () => {
  assert.match(practice, /const hasSaved = saved\.length > 0/);
  assert.match(practice, /hasSaved && courseScope === 'saved' \? savedForLevel : levelCourses/);
  assert.match(practice, /tabs\.hidden = !selectedLevelView \|\| !hasSaved/);
  assert.match(practice, /No saved courses in this level\. Switch to Other Courses/);
});

test('Practice Back follows questions to setup, course list, then level picker', () => {
  assert.match(practice, /parent = null/);
  assert.match(practice, /route\?\.parent === 'courses'/);
  assert.match(practice, /route\?\.parent === 'levels'/);
  assert.match(setup, /cameFromPracticeFlow/);
  assert.match(exam, /location\.replace\(\$\('backLink'\)\.href\)/);
  assert.match(exam, /'courseId','courseIds','course','topicKey','topicName','level'/);
});

test('Practice, Mock Exam and advanced modes are free for signed-in students without Premium preview gating', () => {
  assert.doesNotMatch(setup, /premium\?\.can_view_premium/);
  assert.doesNotMatch(exam, /premium\?\.can_view_premium/);
  assert.match(setup, /state\.kind === 'topic'[\s\S]*?PrimeQuota\.usage/);
  assert.doesNotMatch(exam, /PrimeQuota\.usage/);
  assert.doesNotMatch(exam, /S\.qs\.slice\(0, cap\)/);
  assert.match(accessMigration, /select auth\.uid\(\) is not null/);
  assert.match(practiceMigration, /There is deliberately no Basic-plan 10-answer ceiling/);
  assert.doesNotMatch(practiceMigration, /Basic practice sessions are limited to 10 questions/);
});

test('Question loading uses the verified course_id schema and never queries questions.level', () => {
  assert.match(setup, /state\.qCourseCol = await detectColumn\(T\.questions, \[C\.questionCourse, 'course_id'/);
  assert.match(setup, /The live questions table has no difficulty\/level column/);
  assert.doesNotMatch(setup, /db\.from\(T\.questions\)[\s\S]{0,240}\.eq\(['"]level['"]/);
  assert.match(exam, /get_fast_practice_questions/);
  assert.match(exam, /get_practice_questions/);
  assert.match(practiceMigration, /q\.course_id = any\(p_course_ids\)/);
});

test('Past Questions Take CBT sends its paper question IDs and preserves the course level', () => {
  assert.match(setup, /get_past_question_papers/);
  assert.match(setup, /take\.textContent = 'Take CBT'/);
  assert.match(setup, /ids: ids\.join\(','\)/);
  assert.match(setup, /level: String\(practiceLevelParam \|\| 0\)/);
  assert.match(exam, /idsParam\.slice\(0, wantCount\)/);
  assert.match(practiceMigration, /and q\.is_active = true/);
});

test('Question counts report only active questions and answer feedback keeps session ownership', () => {
  assert.match(practiceMigration, /from public\.questions q\s+where q\.is_active = true/);
  assert.match(practiceMigration, /where s\.id = p_attempt_id and s\.user_id = v_uid/);
  assert.match(practiceMigration, /A valid practice session is required/);
});
