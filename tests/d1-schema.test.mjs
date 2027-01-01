import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const schema = await readFile(new URL('../migrations/0001_prime_cbt_application_core.sql', import.meta.url), 'utf8');
const wrangler = await readFile(new URL('../wrangler.jsonc', import.meta.url), 'utf8');
const architecture = await readFile(new URL('../docs/D1-APPLICATION-DATABASE.md', import.meta.url), 'utf8');
const aiUsageMigration = await readFile(new URL('../migrations/0016_ai_usage_reservation_idempotency.sql', import.meta.url), 'utf8');
const pdfCacheMigration = await readFile(new URL('../migrations/0017_pdf_page_explanations_cache.sql', import.meta.url), 'utf8');
const tursoOwnership = await readFile(new URL('../turso/README.md', import.meta.url), 'utf8');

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
  assert.ok(architecture.includes('Cloudflare D1 (binding DB) is the main application/operational database'));
  assert.ok(architecture.includes('No old-Supabase export is assumed'));
});

test('D1 AI usage settlement is idempotent and PDF explanation cache is stored outside Supabase', () => {
  assert.match(aiUsageMigration, /CREATE INDEX IF NOT EXISTS ai_usage_events_reservation_idx/);
  assert.match(aiUsageMigration, /WHERE reservation_id IS NOT NULL/);
  assert.match(pdfCacheMigration, /CREATE TABLE IF NOT EXISTS page_explanations/);
  assert.match(pdfCacheMigration, /PRIMARY KEY\(material_key,page\)/);
  assert.doesNotMatch(aiUsageMigration + pdfCacheMigration, /DROP TABLE|DROP COLUMN|DELETE FROM|TRUNCATE/i);
});

test('D1 and Turso have non-overlapping canonical ownership boundaries', () => {
  assert.ok(architecture.includes('main application/operational database'));
  assert.ok(architecture.includes('Turso is the dedicated academic-content database'));
  assert.ok(tursoOwnership.includes('D1 remains the main application database'));
  assert.ok(tursoOwnership.includes('D1 is authoritative for institutional directory rows'));
  assert.ok(tursoOwnership.includes("Do not switch live Practice"));
});

test('D1 base profile schema contains completion fields and historical migration is safe on production',async()=>{
  const base=await readFile(new URL('../migrations/0001_prime_cbt_application_core.sql',import.meta.url),'utf8');
  const completion=await readFile(new URL('../migrations/0026_student_profile_completion_fields.sql',import.meta.url),'utf8');
  assert.match(base,/phone_number TEXT, avatar_url TEXT/);
  assert.match(base,/semester TEXT/);
  assert.match(completion,/SELECT 1;/);
  assert.doesNotMatch(completion,/ALTER TABLE student_profiles ADD COLUMN/);
});
