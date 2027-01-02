import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const read = path => readFile(new URL(path, import.meta.url), 'utf8');
const [profile, account, setup, migration, schema, handler, dashboard] = await Promise.all([
  read('../profile.html'), read('../account.html'), read('../profile-setup.html'),
  read('../migrations/0026_student_profile_completion_fields.sql'),
  read('../migrations/0001_prime_cbt_application_core.sql'),
  read('../src/handlers/student-profile.mjs'), read('../src/handlers/dashboard.mjs')
]);

test('main profile display reads student application data only from the D1 API', () => {
  assert.match(profile, /api\('\/api\/dashboard'\)/);
  assert.doesNotMatch(profile, /\.from\(['"]profiles['"]\)|\.rpc\(['"](?:role_system_access_status|premium_access_status|pro_status)['"]/);
  assert.match(profile, /const data = await api\('\/api\/dashboard'\)/);
  assert.match(profile, /programme_name/);
});

test('account editing reads and writes D1-backed profile and academic directory APIs', () => {
  assert.match(account, /\/api\/student-profile/);
  assert.match(account, /\/api\/academic-directory/);
  assert.match(account, /programme_id/);
  assert.match(account, /semester:el\.semester\.value/);
  assert.match(account, /phone_number:el\.phone\.value/);
  assert.match(account, /matriculation_number:el\.matric\.value/);
  assert.doesNotMatch(account, /\.from\(|\.rpc\(|postgres_changes|window\.supabase\.createClient/);
});

test('profile setup writes institution, faculty, department, programme, level and semester to D1', () => {
  assert.match(setup, /programme_id: getId\('programme'\)/);
  assert.match(setup, /semester,/);
  assert.match(setup, /\/api\/student-profile/);
  assert.match(setup, /\/api\/academic-directory/);
  assert.match(setup, /isProfileComplete/);
  assert.doesNotMatch(setup, /school_id: getId\('school'\)[\s\S]*profile_completed/);
});

test('profile completion fields are in the canonical base schema and the historical migration is safe on production', () => {
  assert.match(schema, /phone_number TEXT, avatar_url TEXT/);
  assert.match(schema, /semester TEXT/);
  assert.match(migration, /SELECT 1;/);
  assert.doesNotMatch(migration, /ALTER TABLE student_profiles ADD COLUMN/);
  assert.doesNotMatch(migration, /DROP|DELETE|TRUNCATE/i);
});

test('D1 profile API resolves academic names and enforces hierarchy integrity', () => {
  assert.match(handler, /LEFT JOIN institutions/);
  assert.match(handler, /LEFT JOIN faculties/);
  assert.match(handler, /LEFT JOIN departments/);
  assert.match(handler, /LEFT JOIN programmes/);
  assert.match(handler, /LEFT JOIN academic_levels/);
  assert.match(handler, /The selected institution is unavailable/);
  assert.match(handler, /does not match the selected institution and department/);
});

test('D1 dashboard exposes student-owned semester and avatar rather than Auth metadata copies', () => {
  assert.match(dashboard, /sp\.semester,sp\.avatar_url/);
  assert.match(dashboard, /profile\.avatar_url \|\| metadata\.avatar_url/);
});


test('login routes incomplete academic profiles using the D1 profile API, not Auth metadata', async () => {
  const auth = await read('../auth.html');
  assert.match(auth, /fetch\('\/api\/student-profile'/);
  assert.match(auth, /profile\.institution_id && profile\.faculty_id && profile\.department_id/);
  assert.match(auth, /profile\.academic_level_id && profile\.display_name && profile\.phone_number/);
  assert.doesNotMatch(auth, /needsProfileSetup\(session\.user\)/);
});
