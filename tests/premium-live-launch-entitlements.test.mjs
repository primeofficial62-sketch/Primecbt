import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const api = readFileSync(new URL('../api/admin.js', import.meta.url), 'utf8');
const migration = readFileSync(new URL('../supabase/migrations/20261229214500_prime_premium_live_entitlement_guard.sql', import.meta.url), 'utf8');
const visibilityMigration = readFileSync(new URL('../supabase/migrations/20261229220000_prime_premium_test_visibility_scope.sql', import.meta.url), 'utf8');
const premiumPage = readFileSync(new URL('../premium.html', import.meta.url), 'utf8');
const practiceSetup = readFileSync(new URL('../practice-setup.html', import.meta.url), 'utf8');
const practiceHandler = readFileSync(new URL('../src/handlers/practice-questions.mjs', import.meta.url), 'utf8');

test('Basic defaults match the published Basic allowance while Pro and Elite retain paid features', () => {
  const helper = api.slice(api.indexOf('function defaultPremiumPlanFeatures()'), api.indexOf('// Background work', api.indexOf('function defaultPremiumPlanFeatures()')));
  assert.match(helper, /basicTrialFeatures/);
  assert.match(helper, /'full_mock_exams'/);
  assert.match(helper, /'ai_tutor'.*'learn_ai_tutor'/s);
  assert.match(helper, /result\.basic\[key\] = basicTrialFeatures\.has\(key\)/);
  assert.match(helper, /result\.pro\[key\] = true/);
  assert.match(helper, /result\.elite\[key\] = true/);
  assert.doesNotMatch(helper, /'unlimited_practice'\s*,\s*'full_mock_exams'\s*,\s*'advanced_practice_modes'/);
  assert.doesNotMatch(helper, /key === 'learn_full_lessons'/);
});

test('Premium LIVE lets every account view and buy plans without turning Basic into Pro', () => {
  assert.match(migration, /launch_mode=''live'' or \(launch_mode=''test'' and tester\)/);
  assert.match(migration, /has_access := unlimited_access or grant_tier is not null/);
  assert.match(migration, /or launch_mode=''live''/);
  assert.match(migration, /or \(launch_mode=''test'' and tester\)/);
  assert.match(migration, /is_preview'',\(premium_mode=''test'' and is_tester\)/);
  assert.match(visibilityMigration, /launch_mode=''live'' or \(launch_mode=''test'' and tester\) or unlimited_access/);
  assert.match(migration, /set value\s*=\s*'"live"'::jsonb/);
  assert.match(premiumPage, /access\.is_unlimited===true/);
});

test('D1 enforces Basic ten-question sessions and permits paid tiers up to 500 questions', () => {
  assert.match(practiceSetup, /state\.maxQ = Math\.max\(1, Number\(payload\.limit\) \|\| 10\)/);
  assert.match(practiceSetup, /Pro\/Elite limit: up to 500\/session/);
  assert.match(practiceHandler, /access\.tier===\"basic\"&&!access\.unlimited\?10/);
  assert.match(practiceHandler, /Math\.min\(500,Number\(body\.limit\)\|\|50\)/);
  assert.match(practiceHandler, /requestedIds\.length>sessionLimit/);
  assert.match(practiceHandler, /FROM subscriptions WHERE auth_user_id=/);
});
