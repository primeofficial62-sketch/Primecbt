import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const schema = await readFile(new URL('../migrations/0001_prime_cbt_application_core.sql', import.meta.url), 'utf8');
const wrangler = await readFile(new URL('../wrangler.jsonc', import.meta.url), 'utf8');
const architecture = await readFile(new URL('../docs/D1-APPLICATION-DATABASE.md', import.meta.url), 'utf8');

test('D1 migration creates the agreed application data domains', () => {
  for (const table of [
    'institutions','faculties','departments','programmes','academic_levels','student_profiles',
    'courses','student_course_selections','student_enrollments','course_registrations',
    'subscriptions','payment_transactions','payment_verifications','premium_entitlements',
    'admin_accounts','admin_roles','admin_permissions','admin_account_roles','admin_role_permissions',
    'referral_codes','referrals','community_posts','community_comments','community_connections',
    'notifications','study_plans','study_plan_items','learning_progress','app_settings','audit_logs'
  ]) assert.match(schema, new RegExp('CREATE TABLE IF NOT EXISTS ' + table + '\\s*\\('));
});

test('D1 schema preserves identity and financial history boundaries', () => {
  assert.match(schema, /auth_user_id TEXT PRIMARY KEY/);
  assert.match(schema, /provider_reference TEXT NOT NULL/);
  assert.match(schema, /UNIQUE\\(provider,provider_reference\\)/);
  assert.match(schema, /payment_verifications/);
  assert.match(schema, /ON DELETE RESTRICT/);
  assert.match(schema, /amount_minor INTEGER NOT NULL CHECK\\(amount_minor>=0\\)/);
  assert.doesNotMatch(schema, /DROP TABLE|DROP COLUMN|DELETE FROM|TRUNCATE/i);
});

test('Wrangler applies D1 migrations from the repository migration directory', () => {
  assert.match(wrangler, /"migrations_dir": "migrations"/);
  assert.match(wrangler, /"binding": "DB"/);
});

test('migration notes keep Supabase authentication and D1 application records separate', () => {
  assert.match(architecture, /Supabase Auth remains the identity provider/);
  assert.match(architecture, /Cloudflare D1 .* system of record/);
  assert.match(architecture, /No old-Supabase export is assumed/);
});
