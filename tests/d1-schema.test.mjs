import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const schema = await readFile(new URL('../migrations/0001_prime_cbt_application_core.sql', import.meta.url), 'utf8');
const wrangler = await readFile(new URL('../wrangler.jsonc', import.meta.url), 'utf8');
const architecture = await readFile(new URL('../docs/D1-APPLICATION-DATABASE.md', import.meta.url), 'utf8');

test('D1 migration creates the agreed application data domains', () => {
  for (const table of ['institutions','faculties','departments','programmes','academic_levels','student_profiles','courses','student_course_selections','student_enrollments','course_registrations','subscriptions','payment_transactions','payment_verifications','premium_entitlements','admin_accounts','admin_roles','admin_permissions','admin_account_roles','admin_role_permissions','referral_codes','referrals','community_posts','community_comments','community_connections','notifications','study_plans','study_plan_items','learning_progress','app_settings','audit_logs','course_topics','materials','question_bank','exam_attempts','exam_answers','ai_usage_reservations','ai_usage_events']) {
    assert.ok(schema.includes('CREATE TABLE IF NOT EXISTS ' + table + ' ('), 'missing table: ' + table);
  }
});

test('D1 schema preserves identity and financial history boundaries', () => {
  assert.ok(schema.includes('auth_user_id TEXT PRIMARY KEY'));
  assert.ok(schema.includes('provider_reference TEXT NOT NULL'));
  assert.ok(schema.includes('UNIQUE(provider,provider_reference)'));
  assert.ok(schema.includes('payment_verifications'));
  assert.ok(schema.includes('ON DELETE RESTRICT'));
  assert.ok(schema.includes('amount_minor INTEGER NOT NULL CHECK(amount_minor>=0)'));
  assert.doesNotMatch(schema, /DROP TABLE|DROP COLUMN|DELETE FROM|TRUNCATE/i);
});

test('Wrangler applies D1 migrations from the repository migration directory', () => {
  assert.ok(wrangler.includes('"migrations_dir": "migrations"'));
  assert.ok(wrangler.includes('"binding": "DB"'));
});

test('migration notes keep Supabase authentication and D1 application records separate', () => {
  assert.ok(architecture.includes('Supabase Auth remains the identity provider'));
  assert.ok(architecture.includes('Cloudflare D1 (binding DB) is the system of record'));
  assert.ok(architecture.includes('No old-Supabase export is assumed'));
});

const adminControlSchema = await readFile(new URL('../migrations/0005_admin_panel_control_plane.sql', import.meta.url), 'utf8');

test('D1 Admin Panel control-plane migration includes PIN, sub-admin, settings and audit storage', () => {
  for (const table of ['admin_config','admin_settings','admin_subadmins','admin_subadmin_invites','admin_subadmin_activity','app_flags','premium_unlimited_users','premium_subscription_audit']) {
    assert.ok(adminControlSchema.includes('CREATE TABLE IF NOT EXISTS ' + table + ' ('), 'missing Admin Panel table: ' + table);
  }
  assert.match(adminControlSchema, /pin_hash TEXT/);
  assert.match(adminControlSchema, /failed_attempts INTEGER/);
  assert.match(adminControlSchema, /locked_until TEXT/);
  assert.match(adminControlSchema, /session_version INTEGER/);
  assert.match(adminControlSchema, /CHECK \(json_valid\(permissions\)\)/);
  assert.doesNotMatch(adminControlSchema, /INSERT INTO admin_config[\\s\\S]*pin_hash|DROP TABLE|DELETE FROM/i);
});

test('D1 sub-admin schema supports the fields written by the existing Admin API', () => {
  assert.match(adminControlSchema, /id TEXT PRIMARY KEY DEFAULT \(lower\(hex\(randomblob\(16\)\)\)\)/);
  assert.match(adminControlSchema, /email_verified_at TEXT/);
  assert.match(adminControlSchema, /pin_set_at TEXT/);
  assert.match(adminControlSchema, /expires_at TEXT NOT NULL DEFAULT/);
  assert.match(adminControlSchema, /otp_attempts INTEGER NOT NULL DEFAULT 0/);
});
