import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const [api, admin, proUi, setup, exam, migration] = await Promise.all([
  readFile(new URL('../api/admin.js', import.meta.url), 'utf8'),
  readFile(new URL('../admin/admin.html', import.meta.url), 'utf8'),
  readFile(new URL('../pro-ui.js', import.meta.url), 'utf8'),
  readFile(new URL('../practice-setup.html', import.meta.url), 'utf8'),
  readFile(new URL('../cbt.html', import.meta.url), 'utf8'),
  readFile(new URL('../supabase/migrations/20261225013213_prime_premium_practice_quota_integration.sql', import.meta.url), 'utf8')
]);

test('Basic plan is locked out of Premium entitlements while Pro and Elite remain configurable', () => {
  assert.match(api, /result\.basic\[key\] = false/);
  assert.match(api, /plan === 'basic' \? false/);
  assert.match(admin, /plan === 'basic' \|\| notConnected \? ' disabled'/);
  assert.match(admin, /Basic accounts do not receive Premium feature entitlements/);
});

test('Admin controls include all Premium feature entitlements and only meter actionable features', () => {
  assert.match(admin, /var PREMIUM_METERED_FEATURES = \['full_mock_exams','advanced_practice_modes'/);
  assert.match(admin, /PREMIUM_FEATURES\.filter\(function \(feature\) \{ return PREMIUM_METERED_FEATURES\.indexOf\(feature\[0\]\) >= 0; \}\)/);
  assert.match(api, /const PREMIUM_METERED_FEATURE_KEYS = \["full_mock_exams","advanced_practice_modes"/);
  assert.match(api, /PREMIUM_METERED_FEATURE_KEYS\.forEach/);
  assert.match(admin, /Unlimited CBT practice/);
  assert.match(admin, /Full-length mock examinations/);
  assert.match(admin, /Advanced practice modes/);
});

test('Basic practice question cap is configurable in admin and reflected in student plan benefits', () => {
  assert.match(api, /practice_question_limit/);
  assert.match(api, /prime_admin_premium_usage_summary/);
  assert.match(migration, /create or replace function public\.prime_admin_premium_usage_summary/);
  assert.match(api, /between 1 and 500 questions per session/);
  assert.match(admin, /Basic questions per practice session/);
  assert.match(admin, /Practice questions today/);
  assert.match(admin, /Practice questions · 30 days/);
  assert.match(proUi, /Basic practice · ' \+ Number\(planConfig\.practice_question_limit \|\| 10\)/);
  assert.match(proUi, /planConfig\.usage_limits/);
});

test('Setup and direct CBT links both use the same server-configured question cap', () => {
  assert.match(setup, /db\.rpc\('prime_practice_question_limit'/);
  assert.match(setup, /Basic limit: ' \+ state\.maxQ \+ '\/session/);
  assert.match(exam, /db\.rpc\('prime_practice_question_limit'/);
  assert.match(exam, /wantCount = Math\.min\(wantCount, Math\.max\(1, Number\(questionLimit\)\)\)/);
});

test('Server usage enforcement meters mock and advanced practice and records practice question activity', () => {
  assert.match(migration, /prime_consume_premium_usage\(v_feature\)/);
  assert.match(migration, /full_mock_exams/);
  assert.match(migration, /advanced_practice_modes/);
  assert.match(migration, /p_feature_key = 'unlimited_practice'/);
  assert.match(migration, /premium_usage_events\(user_id, feature_key, plan_tier, usage_units, metadata, session_id\)/);
  assert.match(migration, /v_question_limit is not null and jsonb_array_length\(p_answers\) > v_question_limit/);
  assert.match(migration, /add column if not exists usage_units integer/);
  assert.match(migration, /add column if not exists metadata jsonb/);
  assert.match(migration, /add column if not exists session_id uuid/);
});

test('Student package benefits are derived from actual entitlements and configured quotas', () => {
  assert.match(proUi, /unlimited_practice: 'Unlimited CBT practice'/);
  assert.match(proUi, /full_mock_exams: 'Full-length mock examinations'/);
  assert.match(proUi, /advanced_practice_modes: 'Advanced practice modes'/);
  assert.match(proUi, /rule\.limit !== null/);
  assert.match(migration, /'practice_question_limit'/);
  assert.match(migration, /'usage_limits'/);
});

test('Unused parallel activity ledger is cleaned up after consolidating on premium_usage_events', () => {
  assert.match(migration, /drop table if exists public\.premium_activity_usage cascade/);
  assert.match(migration, /drop function if exists public\.prime_consume_premium_activity/);
  assert.match(migration, /delete from public\.admin_settings where key = 'premium_activity_limits'/);
});
