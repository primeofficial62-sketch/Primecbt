import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const [setup, exam, entitlements, weakMigration, pastMigration, planEntitlements, questionLimitMigration, paidPracticeMigration] = await Promise.all([
  readFile(new URL('../practice-setup.html', import.meta.url), 'utf8'),
  readFile(new URL('../cbt.html', import.meta.url), 'utf8'),
  readFile(new URL('../supabase/migrations/20261224181854_prime_unlimited_override_consistency.sql', import.meta.url), 'utf8'),
  readFile(new URL('../supabase/migrations/20261224230000_prime_weak_topics_retrieval.sql', import.meta.url), 'utf8'),
  readFile(new URL('../supabase/migrations/20261223173000_prime_practice_unlimited_and_active_question_counts.sql', import.meta.url), 'utf8'),
  readFile(new URL('../supabase/migrations/20261224231955_prime_plan_entitlements_and_basic_question_cap.sql', import.meta.url), 'utf8'),
  readFile(new URL('../supabase/migrations/20261225000113_prime_practice_question_limits_from_admin.sql', import.meta.url), 'utf8'),
  readFile(new URL('../supabase/migrations/20261224235844_prime_premium_activity_restore_paid_practice_entitlements.sql', import.meta.url), 'utf8')
]);

test('Weak Topics reads incorrect answers from the real completed CBT session history', () => {
  assert.match(setup, /db\.rpc\('get_weak_practice_question_ids'/);
  assert.match(setup, /p_course_id: state\.course\[C\.courseId\]/);
  assert.match(setup, /row && row\.question_id/);
  assert.doesNotMatch(setup, /WEAK_TABLES|question_attempts|user_answers|test_answers/);
  assert.match(weakMigration, /from public\.cbt_sessions s[\s\S]*?join public\.cbt_session_answers a on a\.session_id = s\.id/);
  assert.match(weakMigration, /s\.user_id = v_uid/);
  assert.match(weakMigration, /s\.course_id = p_course_id/);
  assert.match(weakMigration, /a\.selected_index is not null/);
  assert.match(weakMigration, /a\.is_correct is false/);
  assert.match(weakMigration, /q\.is_active is true/);
});

test('Weak Topics RPC is authenticated, owner-scoped and bounded', () => {
  assert.match(weakMigration, /if v_uid is null then[\s\S]*?raise exception 'Not signed in'/);
  assert.match(weakMigration, /greatest\(1, least\(coalesce\(p_limit, 500\), 500\)\)/);
  assert.match(weakMigration, /revoke all on function public\.get_weak_practice_question_ids\(uuid, integer\) from public, anon/);
  assert.match(weakMigration, /grant execute on function public\.get_weak_practice_question_ids\(uuid, integer\) to authenticated/);
});

test('Practice and Timed modes are selectable and default to untimed Practice', () => {
  assert.match(setup, /mode: 'practice'/);
  assert.match(setup, /PREF_KEY = 'primecbt:practice-setup-v2'/);
  assert.match(setup, /hasCurrentPrefs && \['practice', 'timed'\]\.includes\(saved\.mode\)/);
  assert.doesNotMatch(setup, /state\.mode = 'timed'; \/\/ Practice Questions/);
  assert.match(setup, /\$\('modeSection'\)\.hidden = state\.kind !== 'generic'/);
  assert.match(setup, /data-value="practice"/);
  assert.match(setup, /data-value="timed"/);
  assert.match(setup, /state\.mode = card\.dataset\.value === 'timed' \? 'timed' : 'practice'/);
  assert.match(setup, /const isTimed = \(\) => state\.kind === 'mock' \|\| state\.kind === 'timed' \|\| state\.mode === 'timed'/);
  assert.match(setup, /\$\('timeSection'\)\.hidden = !isTimed\(\) \|\| state\.kind === 'mock'/);
});

test('Timed Practice passes its selected time limit and starts a deadline-based timer', () => {
  assert.match(setup, /mode: timed \? 'timed' : 'practice'/);
  assert.match(setup, /out\.set\('minutes', String\(totalMinutes\(\)\)\)/);
  assert.match(exam, /const totalSecs = \(\) => minutesParam \? minutesParam \* 60/);
  assert.match(exam, /S\.endAt = Date\.now\(\) \+ totalSecs\(\) \* 1000/);
  assert.match(exam, /if \(left <= 0 && !S\.submitting && !S\.done\)[\s\S]*?submit\(true\)/);
  assert.match(exam, /else refreshTimer\(\)/);
});

test('Basic practice stays available with a configurable question cap while premium practice modes require a paid plan', () => {
  assert.match(entitlements, /'practice_free_access', true/);
  assert.match(planEntitlements, /Basic receives no feature classified as Premium/);
  assert.match(planEntitlements, /full_mock_exams/);
  assert.match(planEntitlements, /advanced_practice_modes/);
  assert.match(questionLimitMigration, /prime_practice_question_limit/);
  assert.match(questionLimitMigration, /Practice sessions are limited to % questions/);
  assert.match(setup, /db\.rpc\('prime_practice_question_limit'/);
  assert.match(exam, /db\.rpc\('prime_practice_question_limit'/);
  assert.match(paidPracticeMigration, /and has_access/);
});

test('Past Questions remain course-scoped, active-question-only and fall back to Quick Practice', () => {
  assert.match(setup, /get_past_question_papers/);
  assert.match(setup, /showMessage\('No past questions yet'/);
  assert.match(setup, /'Try Quick Practice', toQuick/);
  assert.match(setup, /ids: ids\.join\(','\)/);
  assert.match(pastMigration, /q\.is_active = true/);
  assert.match(exam, /requested question IDs returned no rows; falling back to course bank/);
});
