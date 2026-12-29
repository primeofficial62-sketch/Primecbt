import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const adminApi = readFileSync(new URL('../api/admin.js', import.meta.url), 'utf8');
const adminUi = readFileSync(new URL('../admin/admin.html', import.meta.url), 'utf8');

test('Premium test-account admin actions use one canonical approved list', () => {
  const add = adminApi.slice(adminApi.indexOf('async premium_test_account_add'), adminApi.indexOf('async premium_test_account_remove'));
  const remove = adminApi.slice(adminApi.indexOf('async premium_test_account_remove'), adminApi.indexOf('async premium_set'));
  const premiumGet = adminApi.slice(adminApi.indexOf('async premium_get'), adminApi.indexOf('async premium_analytics'));
  assert.match(add, /await requireAuth\(req\)/);
  assert.match(add, /await findAuthUserByEmail\(email\)/);
  assert.match(add, /current\.includes\(email\)/);
  assert.match(add, /current\.length >= 500/);
  assert.match(add, /const keys = 'premium_preview_emails'/);
  assert.match(add, /for \(const key of \['premium_preview_emails'\]\)/);
  assert.doesNotMatch(add, /pro_test_emails|paystack_test_emails/);
  assert.match(remove, /await requireAuth\(req\)/);
  assert.match(remove, /value !== email/);
  assert.match(remove, /const keys = 'premium_preview_emails'/);
  assert.match(remove, /for \(const key of \['premium_preview_emails'\]\)/);
  assert.doesNotMatch(remove, /pro_test_emails|paystack_test_emails/);
  assert.match(premiumGet, /premium_preview_emails/);
  assert.doesNotMatch(premiumGet, /pro_test_emails|paystack_test_emails/);
  assert.match(adminApi, /premium_test_account_add:'pro_manage'/);
  assert.match(adminApi, /premium_test_account_remove:'pro_manage'/);
});

test('All test-account consumers use the same Premium-approved list', () => {
  const proGet = adminApi.slice(adminApi.indexOf('async pro_get'), adminApi.indexOf('async pro_set_semester'));
  const quizGet = adminApi.slice(adminApi.indexOf('async quiz_challenge_visibility_get'), adminApi.indexOf('async quiz_challenge_visibility_set'));
  assert.match(proGet, /set\.premium_preview_emails/);
  assert.doesNotMatch(proGet, /pro_test_emails|paystack_test_emails/);
  assert.match(quizGet, /values\.premium_preview_emails/);
  assert.doesNotMatch(quizGet, /pro_test_emails|paystack_test_emails/);
  assert.doesNotMatch(adminApi, /quiz_challenge_test_accounts_set/);
  assert.doesNotMatch(adminUi, /id="qcTestEmail"|id="qcTestAdd"/);
  assert.match(adminUi, /Approved in Premium Access Control/);
});

test('Premium admin UI exposes individual add and remove controls for approved testers', () => {
  assert.match(adminUi, /id="premiumTestAccountEmail"/);
  assert.match(adminUi, /id="premiumTestAccountAdd"/);
  assert.match(adminUi, /data-premium-test-remove=/);
  assert.match(adminUi, /api\('premium_test_account_add'/);
  assert.match(adminUi, /api\('premium_test_account_remove'/);
});

test('Premium launch visibility is independent of Paystack payment routing', () => {
  const setMode = adminApi.slice(adminApi.indexOf('async pro_set_mode'), adminApi.indexOf('async referral_admin_get'));
  const premiumSet = adminApi.slice(adminApi.indexOf('async premium_set'), adminApi.indexOf('// Theme rollout'));
  assert.match(setMode, /premium_launch_mode/);
  assert.match(setMode, /pro_mode/);
  assert.match(premiumSet, /premium_launch_mode/);
  assert.match(premiumSet, /launchMode === 'test'/);
  assert.doesNotMatch(premiumSet, /key: 'pro_mode'/);
  assert.match(premiumSet, /Paystack's global TEST\\/LIVE environment independent/);
  assert.match(adminApi, /payment_mode: values\.pro_mode === 'test' \? 'test'/);
});

test('Premium admin reports the actual Paystack payment environment', () => {
  assert.match(adminUi, /id="premiumPaymentEnvironment"/);
  assert.match(adminUi, /TEST PAYMENTS — test credentials only/);
  assert.doesNotMatch(adminUi, /Paystack uses live charges/);
});


test('Launching Premium LIVE does not require or rewrite test-account emails or Paystack mode', () => {
  const premiumSet = adminApi.slice(adminApi.indexOf('async premium_set'), adminApi.indexOf('// Theme rollout'));
  assert.match(premiumSet, /if \\(launchMode === 'test'\\)/);
  assert.match(premiumSet, /key: 'premium_preview_emails'/);
  assert.match(premiumSet, /key: 'premium_launch_mode'/);
  assert.doesNotMatch(premiumSet, /key: 'pro_mode'/);
  assert.match(premiumSet, /currentPreviewEmails/);
});


test('Launching Premium LIVE does not require or rewrite test-account emails', () => {
  const premiumSet = adminApi.slice(adminApi.indexOf('async premium_set'), adminApi.indexOf('// Theme rollout'));
  assert.match(premiumSet, /if \\(launchMode === 'test'\\)/);
  assert.match(premiumSet, /key: 'premium_preview_emails'/);
  assert.match(premiumSet, /key: 'premium_launch_mode'/);
  assert.doesNotMatch(premiumSet, /key: 'pro_mode'/);
  assert.match(premiumSet, /currentPreviewEmails/);
});
