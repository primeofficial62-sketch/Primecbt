import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const [migration, setup, exam, quota, worker, premiumAccess, proUi, home, profile, premiumPage, practiceLimits] = await Promise.all([
  readFile(new URL('../supabase/migrations/20261224231955_prime_plan_entitlements_and_basic_question_cap.sql', import.meta.url), 'utf8'),
  readFile(new URL('../practice-setup.html', import.meta.url), 'utf8'),
  readFile(new URL('../cbt.html', import.meta.url), 'utf8'),
  readFile(new URL('../quota.js', import.meta.url), 'utf8'),
  readFile(new URL('../src/index.mjs', import.meta.url), 'utf8'),
  readFile(new URL('../prime-ai-access.js', import.meta.url), 'utf8'),
  readFile(new URL('../pro-ui.js', import.meta.url), 'utf8'),
  readFile(new URL('../home.html', import.meta.url), 'utf8'),
  readFile(new URL('../profile.html', import.meta.url), 'utf8'),
  readFile(new URL('../premium.html', import.meta.url), 'utf8'),
  readFile(new URL('../supabase/migrations/20261225000113_prime_practice_question_limits_from_admin.sql', import.meta.url), 'utf8')
]);

test('Basic no longer receives unlimited practice, full mock exams or advanced practice modes', () => {
  assert.match(migration, /\{basic,unlimited_practice\}.*'false'/);
  assert.match(migration, /\{basic,full_mock_exams\}.*'false'/);
  assert.match(migration, /\{basic,advanced_practice_modes\}.*'false'/);
  assert.match(migration, /\{basic,learn_full_lessons\}.*'false'/);
  assert.match(migration, /feature_enabled :=/);
  assert.match(migration, /v_old text := \$old\$if feature_key in/);
  assert.match(migration, /v_new text := \$new\$feature_enabled :=/);
  assert.match(migration, /and has_access;\$new\$/);
  assert.doesNotMatch(migration, /regexp_replace/);
  assert.match(migration, /prime_full_practice_access\(\)[\s\S]*?feature_flags[\s\S]*?unlimited_practice/);
});

test('Paid access requires a verified successful non-test payment for the active profile plan', () => {
  assert.match(migration, /pp\.status = 'success'/);
  assert.match(migration, /pp\.verified_at is not null/);
  assert.match(migration, /pp\.paid_at is not null/);
  assert.match(migration, /pp\.reference not like 'TEST-%'/);
  assert.match(migration, /pp\.plan_code = p\.plan_code/);
  assert.match(migration, /uid = auth\.uid\(\)/);
  assert.match(migration, /revoke all on function public\.is_pro\(uuid\) from public, anon, authenticated, service_role/);
  assert.match(migration, /grant execute on function public\.is_pro\(uuid\) to service_role/);
  assert.match(migration, /p\.plan_expires_at is null or p\.plan_expires_at > now\(\)/);
  assert.doesNotMatch(migration.match(/create or replace function public\.is_pro[\s\S]*?\$function\$;/)?.[0] || '', /public\.pro_mode\(\) = 'live' or/);
});

test('Basic is capped at 10 questions in setup, CBT loading, answer feedback and submission', () => {
  assert.match(migration, /max_questions = 10/);
  assert.match(migration, /coalesce\(maxq, 10\)/);
  assert.match(practiceLimits, /Practice sessions are limited to % questions/);
  assert.match(setup, /db\.rpc\('premium_access_status'/);
  assert.match(setup, /db\.rpc\('prime_practice_question_limit'/);
  assert.match(setup, /const capQ = \(\) => state\.maxQ === null \? Infinity/);
  assert.match(exam, /wantCount = Math\.min\(wantCount, Math\.max\(1, Number\(questionLimit\)\)\)/);
  assert.match(exam, /p_mode:\(kind \|\| 'general'\) \+ '\\|' \+ mode/);
});

test('Mock Exams and Weak Topics are protected by server-side Premium entitlements', () => {
  assert.match(migration, /p_mode = 'mock'[\s\S]*?prime_premium_feature_allowed\('full_mock_exams'\)/);
  assert.match(migration, /p_mode = 'weak'[\s\S]*?prime_premium_feature_allowed\('advanced_practice_modes'\)/);
  assert.match(migration, /v_kind = 'mock'[\s\S]*?prime_premium_feature_allowed\('full_mock_exams'\)/);
  assert.match(migration, /v_kind = 'weak'[\s\S]*?prime_premium_feature_allowed\('advanced_practice_modes'\)/);
  assert.match(migration, /get_weak_practice_question_ids\(uuid, integer\)/);
  assert.match(migration, /Weak Topics requires an active eligible plan/);
  assert.match(exam, /premium\?\.feature_flags\?\.advanced_practice_modes !== true/);
  assert.match(exam, /premium\?\.feature_flags\?\.full_mock_exams !== true/);
  assert.match(quota, /weak: 'weak'/);
  assert.match(setup, /state\.kind === 'weak' && premium\?\.feature_flags\?\.advanced_practice_modes !== true/);
  assert.match(setup, /state\.kind === 'mock' && premium\?\.feature_flags\?\.full_mock_exams !== true/);
});

test('Direct result submission cannot bypass the Basic cap or the idempotent receipt path', () => {
  assert.match(migration, /revoke all on function public\.submit_practice_session\(uuid, text, jsonb, integer\) from public, anon, authenticated/);
  assert.match(migration, /revoke all on function public\.submit_practice_session\(uuid, text, jsonb, integer, text, text\) from public, anon, authenticated/);
  assert.match(migration, /create or replace function public\.submit_practice_session_once/);
  assert.match(migration, /select r\.result_id[\s\S]*?from public\.cbt_submission_receipts/);
  assert.match(practiceLimits, /v_question_limit is not null and jsonb_array_length\(p_answers\) > v_question_limit/);
});

test('AI and other Premium APIs continue to use the central server-side feature gate', () => {
  assert.match(worker, /primeAiAccessResponse/);
  assert.match(worker, /prime_consume_premium_activity/);
  assert.match(worker, /\/api\/explain/);
  assert.match(worker, /\/api\/study-tools/);
  assert.match(premiumAccess, /premium_access_status/);
  assert.match(premiumAccess, /feature_flags/);
  assert.match(proUi, /var alwaysFreeFeatures = \[\]/);
  assert.match(migration, /l\.feature in \(''general'',''quick'',''topic'',''timed'',''past''\)/);
  assert.doesNotMatch(proUi, /mock: 'Mock exams'/);
  assert.doesNotMatch(proUi, /alwaysFreeFeatures = \['unlimited_practice'/);
  assert.match(home, /pro-ui\.js\?v=20261225-premium-activity-4/);
  assert.match(profile, /pro-ui\.js\?v=20261225-premium-activity-4/);
  assert.match(premiumPage, /pro-ui\.js\?v=20261225-premium-activity-4/);
});

test('Quota status reports actual plan entitlement and Basic session limits', () => {
  assert.match(migration, /'unlimited', coalesce\(\(premium->'feature_flags'->>'unlimited_practice'\)::boolean, false\)/);
  assert.match(practiceLimits, /'question_limit', public\.prime_practice_question_limit\(\)/);
  assert.match(migration, /and feature in \('general','quick','topic','timed','past'\)/);
  assert.match(migration, /'free_access', true/);
});
