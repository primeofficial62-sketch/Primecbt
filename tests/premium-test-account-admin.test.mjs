import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const adminApi = readFileSync(new URL('../api/admin.js', import.meta.url), 'utf8');
const adminUi = readFileSync(new URL('../admin/admin.html', import.meta.url), 'utf8');

test('Premium test-account admin actions validate, deduplicate and update both access allowlists', () => {
  const add = adminApi.slice(adminApi.indexOf('async premium_test_account_add'), adminApi.indexOf('async premium_test_account_remove'));
  const remove = adminApi.slice(adminApi.indexOf('async premium_test_account_remove'), adminApi.indexOf('async premium_set'));
  assert.match(add, /await requireAuth\(req\)/);
  assert.match(add, /!\/\^\[\^\\s@\]\+@\[\^\\s@\]\+\\\.\[\^\\s@\]\+\$\/\.test\(email\)/);
  assert.match(remove, /!\/\^\[\^\\s@\]\+@\[\^\\s@\]\+\\\.\[\^\\s@\]\+\$\/\.test\(email\)/);
  assert.match(add, /await findAuthUserByEmail\(email\)/);
  assert.match(add, /including Google OAuth users/);
  assert.doesNotMatch(add, /authLookup\.users/);
  assert.match(add, /premium_preview_emails,pro_test_emails/);
  assert.match(add, /current\.includes\(email\)/);
  assert.match(add, /current\.length >= 500/);
  assert.match(add, /premium_preview_emails', 'pro_test_emails/);
  assert.match(remove, /await requireAuth\(req\)/);
  assert.match(remove, /value !== email/);
  assert.match(remove, /premium_preview_emails', 'pro_test_emails', 'paystack_test_emails/);
  assert.match(adminApi, /premium_test_account_add:'pro_manage'/);
  assert.match(adminApi, /premium_test_account_remove:'pro_manage'/);
});

test('Quiz Challenges reuses the shared approved PRIME CBT test-account list', () => {
  const get = adminApi.slice(adminApi.indexOf('async quiz_challenge_visibility_get'), adminApi.indexOf('async quiz_challenge_test_accounts_set'));
  const set = adminApi.slice(adminApi.indexOf('async quiz_challenge_test_accounts_set'), adminApi.indexOf('async quiz_challenge_visibility_set'));
  assert.match(get, /premium_preview_emails,pro_test_emails,paystack_test_emails/);
  assert.doesNotMatch(get, /imodumicheal519@gmail\.com/);
  assert.match(set, /premium_preview_emails', 'pro_test_emails', 'paystack_test_emails', 'quiz_challenge_test_emails/);
});

test('Premium admin UI exposes individual add and remove controls for test accounts', () => {
  assert.match(adminUi, /id="premiumTestAccountEmail"/);
  assert.match(adminUi, /id="premiumTestAccountAdd"/);
  assert.match(adminUi, /data-premium-test-remove=/);
  assert.match(adminUi, /api\('premium_test_account_add'/);
  assert.match(adminUi, /api\('premium_test_account_remove'/);
});


test('Premium admin reports the actual Paystack payment environment and does not claim test mode uses live charges', () => {
  assert.match(adminApi, /premium_launch_mode,pro_mode,premium_preview_emails/);
  assert.match(adminApi, /payment_mode: values\.pro_mode === 'test' \? 'test'/);
  assert.match(adminUi, /id="premiumPaymentEnvironment"/);
  assert.match(adminUi, /TEST PAYMENTS — test credentials only/);
  assert.doesNotMatch(adminUi, /Paystack uses live charges/);
});


test('Quiz Challenges has no duplicate test-account editor and reads the shared approved tester list', () => {
  const adminPage = fs.readFileSync(path.join(root, 'admin/admin.html'), 'utf8');
  const get = adminApi.slice(adminApi.indexOf('async quiz_challenge_visibility_get'), adminApi.indexOf('async quiz_challenge_visibility_set'));
  assert.match(get, /premium_preview_emails,pro_test_emails,paystack_test_emails/);
  assert.doesNotMatch(adminPage, /id="qcTestEmail"|id="qcTestAdd"|quiz_challenge_test_accounts_set/);
  assert.match(adminPage, /Approved in Premium Access Control/);
});
