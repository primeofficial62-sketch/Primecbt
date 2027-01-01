import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const [practice, setup, exam, results, entitlements, mockEntitlements, mockFreeKeys] = await Promise.all([
  readFile(new URL('../practice.html', import.meta.url), 'utf8'),
  readFile(new URL('../practice-setup.html', import.meta.url), 'utf8'),
  readFile(new URL('../cbt.html', import.meta.url), 'utf8'),
  readFile(new URL('../results.html', import.meta.url), 'utf8'),
  readFile(new URL('../supabase/migrations/20261224231955_prime_plan_entitlements_and_basic_question_cap.sql', import.meta.url), 'utf8'),
  readFile(new URL('../supabase/migrations/20261228152740_fix_basic_mock_quota_entitlement.sql', import.meta.url), 'utf8'),
  readFile(new URL('../supabase/migrations/20261228153107_basic_mock_free_keys_entitlement.sql', import.meta.url), 'utf8')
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
  assert.match(setup, /rpcWithRetry\('premium_access_status'/);
  assert.match(setup, /state\.maxQ = premium\?\.feature_flags\?\.unlimited_practice === true \? null : 10/);
  assert.match(setup, /countInput\.max = String\(Math\.max\(1, Math\.min\(avail, capQ\(\)\)\)\)/);
  assert.match(setup, /Basic limit: 10\/session/);
  assert.match(setup, /Unlimited per session/);
});

test('Basic can open Mock Exams while Weak Topics remains restricted', () => {
  assert.match(setup, /state\.kind === 'weak' && premium\?\.feature_flags\?\.advanced_practice_modes !== true/);
  assert.doesNotMatch(setup, /state\.kind === 'mock' && premium\?\.feature_flags\?\.full_mock_exams !== true/);
  assert.match(setup, /Weak Topics is not available/);
  assert.doesNotMatch(setup, /Upgrade to|View Plans|premium\\.html/);
  assert.doesNotMatch(setup, /Full Mock Exams are not available/);
  assert.doesNotMatch(setup, /Upgrade to|View Plans|premium\\.html/);
  assert.doesNotMatch(practice, /m\.route !== 'Mock Exam' \|\| premiumFeatureFlags\.full_mock_exams === true/);
});

test('CBT direct links re-check entitlements and cap Basic question loading', () => {
  assert.match(exam, /rpcWithRetry\('premium_access_status'\)/);
  assert.match(exam, /wantCount = Math\.min\(wantCount, 10\)/);
  assert.match(exam, /kind === 'weak' && features\.advanced_practice_modes !== true/);
  assert.match(exam, /mock: 'mock'/);
  assert.match(exam, /await ensureSession\(\)/);
  assert.match(entitlements, /Basic practice sessions are limited to 10 questions/);
  assert.match(mockEntitlements, /full_mock_exams}', 'true'/);
  assert.match(mockEntitlements, /max_questions = 10/);
  assert.match(mockFreeKeys, /free_keys text\[\] := array\[''full_mock_exams''\]/);
});

test('Session creation, feedback and final submission are server-enforced and retry-safe', () => {
  assert.match(exam, /rpcWithRetry\('start_practice_session', \{ p_mode: qMode, p_attempt: S\.attemptId \}\)/);
  assert.match(exam, /rpcWithRetry\('check_practice_answer_feedback'/);
  assert.match(exam, /rpcWithRetry\('submit_practice_session_once'/);
  assert.match(exam, /p_mode:\(qMode \|\| 'general'\) \+ '\\|' \+ mode/);
  assert.match(entitlements, /jsonb_array_length\(p_answers\) > 10/);
  assert.match(entitlements, /pg_advisory_xact_lock\(hashtextextended\(v_uid::text \|\| ':' \|\| p_attempt_id::text, 0\)\)/);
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


test('Basic Mock Exams are ten questions and transient CBT API failures are retried safely', () => {
  assert.match(setup, /state\.kind === 'mock'\) \{ state\.count = Math\.min\(state\.maxQ === null \? 30 : 10, poolSize\(\)\); return; \}/);
  assert.match(setup, /poolSize\(\) < \(state\.maxQ === null \? 30 : 10\)/);
  assert.match(setup, /out\.set\('count', String\(state\.count\)\)/);
  assert.match(setup, /MOCK_DURATION_SECONDS/);
  assert.match(exam, /async function rpcWithRetry\(/);
  assert.match(exam, /attempt === 2/);
  assert.match(exam, /rpcWithRetry\('start_practice_session'/);
  assert.match(exam, /rpcWithRetry\('submit_practice_session_once'/);
  assert.match(practice, /async function fetchAcademicApi\(/);
  assert.match(practice, /attempt === 2/);
});
