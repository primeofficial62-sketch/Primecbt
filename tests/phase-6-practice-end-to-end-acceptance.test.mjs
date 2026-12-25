import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const [practice, setup, exam, results, entitlements, practiceLimits] = await Promise.all([
  readFile(new URL('../practice.html', import.meta.url), 'utf8'),
  readFile(new URL('../practice-setup.html', import.meta.url), 'utf8'),
  readFile(new URL('../cbt.html', import.meta.url), 'utf8'),
  readFile(new URL('../results.html', import.meta.url), 'utf8'),
  readFile(new URL('../supabase/migrations/20261224231955_prime_plan_entitlements_and_basic_question_cap.sql', import.meta.url), 'utf8'),
  readFile(new URL('../supabase/migrations/20261225230000_prime_premium_practice_quota_integration.sql', import.meta.url), 'utf8')
]);

test('Practice starts with exactly six academic levels and renders their course counts', () => {
  assert.match(practice, /const levels = \[100,\s*200,\s*300,\s*400,\s*500,\s*600\]/);
  assert.match(practice, /data-level=\"100\"/);
  assert.match(practice, /data-level=\"600\"/);
  assert.match(practice, /groupByCode\(catalogueCourses\.filter\(c => courseLevel\(c\) === level\)\)/);
  assert.match(practice, /plural\(count, 'course'\)/);
});

test('Level → courses → course navigation creates reversible same-page history entries', () => {
  assert.match(practice, /pushPracticeRoute\('courses', level, null, 'levels'\)/);
  assert.match(practice, /pushPracticeRoute\('course', selectedLevelView, courseId, 'courses'\)/);
  assert.match(practice, /window\.addEventListener\('popstate', restorePracticeRoute\)/);
  assert.match(practice, /if \(route\?\.parent === 'courses' && history\.length > 1\) history\.back\(\)/);
  assert.match(practice, /if \(route\?\.parent === 'levels' && history\.length > 1\) history\.back\(\)/);
  assert.match(practice, /applyLevelCourses\(selectedLevelView\)/);
});

test('Course cards preserve course identity, grouped course IDs and selected level into setup', () => {
  assert.match(practice, /courseId=' \+ enc\(c\.id\)/);
  assert.match(practice, /courseIds=' \+ enc\(c\.ids\.join\(','\)\)/);
  assert.match(practice, /level=' \+ enc\(selectedLevelView\)/);
  assert.match(practice, /practice-setup\.html\?courseId=/);
});

test('Setup verifies plan before displaying question choices and visibly explains Basic limit', () => {
  assert.match(setup, /db\.rpc\('premium_access_status'/);
  assert.match(setup, /db\.rpc\('prime_practice_question_limit'/);
  assert.match(setup, /countInput\.max = String\(Math\.max\(1, Math\.min\(avail, capQ\(\)\)\)\)/);
  assert.match(setup, /Basic limit: ' \+ state\.maxQ \+ '\/session/);
  assert.match(setup, /Unlimited per session/);
});

test('Basic cannot open Mock Exams or Weak Topics from the setup screen', () => {
  assert.match(setup, /state\.kind === 'weak' && premium\?\.feature_flags\?\.advanced_practice_modes !== true/);
  assert.match(setup, /state\.kind === 'mock' && premium\?\.feature_flags\?\.full_mock_exams !== true/);
  assert.match(setup, /Weak Topics is a Premium feature/);
  assert.match(setup, /Full Mock Exams are a Premium feature/);
  assert.match(practice, /m\.route !== 'Mock Exam' \|\| premiumFeatureFlags\.full_mock_exams === true/);
});

test('CBT direct links re-check entitlements and cap Basic question loading', () => {
  assert.match(exam, /db\.rpc\('premium_access_status'\)/);
  assert.match(exam, /db\.rpc\('prime_practice_question_limit'/);
  assert.match(exam, /kind === 'weak' && features\.advanced_practice_modes !== true/);
  assert.match(exam, /kind === 'mock' \|\| P\.get\('exam'\) === '1'/);
  assert.match(exam, /await ensureSession\(\)/);
  assert.match(entitlements, /Basic practice sessions are limited to 10 questions/);
});

test('Session creation, feedback and final submission are server-enforced and retry-safe', () => {
  assert.match(exam, /db\.rpc\('start_practice_session', \{ p_mode: qMode, p_attempt: S\.attemptId \}\)/);
  assert.match(exam, /db\.rpc\('check_practice_answer_feedback'/);
  assert.match(exam, /db\.rpc\('submit_practice_session_once'/);
  assert.match(exam, /p_mode:\(kind \|\| 'general'\) \+ '\\|' \+ mode/);
  assert.match(entitlements, /jsonb_array_length\(p_answers\) > 10/);
  assert.match(practiceLimits, /v_question_limit is not null and jsonb_array_length\(p_answers\) > v_question_limit/);
  assert.match(entitlements, /pg_advisory_xact_lock\(hashtextextended\(v_uid::text \|\| ':' \|\| p_attempt_id::text, 0\)\)/);
  assert.match(practiceLimits, /prime_consume_premium_usage\(v_feature\)/);
  assert.match(practiceLimits, /premium_usage_events\(user_id, feature_key, plan_tier, usage_units, metadata, session_id\)/);
});

test('Timed mode starts after question loading and auto-submits at the deadline', () => {
  assert.match(setup, /mode: timed \? 'timed' : 'practice'/);
  assert.match(exam, /S\.endAt = Date\.now\(\) \+ totalSecs\(\) \* 1000/);
  assert.match(exam, /if \(left <= 0 && !S\.submitting && !S\.done\)[\s\S]*?submit\(true\)/);
});

test('Leaving an unfinished CBT session does not submit or create a result', () => {
  assert.match(exam, /Exit this session without submitting\?/);
  assert.match(exam, /clearSaved\(\);[\s\S]*?location\.replace\(\$\('backLink'\)\.href\)/);
  assert.match(exam, /location\.href = \`\$\{CONFIG\.resultsPage\}\?result=/);
  assert.match(exam, /S\.done = true/);
});

test('Results review remains connected to completed result records and explanations', () => {
  assert.match(results, /result/);
  assert.match(results, /Explanation not available for this question yet/);
  assert.match(results, /review-option-explanation/);
  assert.match(exam, /location\.href = \`\$\{CONFIG\.resultsPage\}\?result=/);
});
