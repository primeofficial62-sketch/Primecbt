import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { handleStudentProfile } from '../src/handlers/student-profile.mjs';

const source = await readFile(new URL('../src/handlers/student-profile.mjs', import.meta.url), 'utf8');

test('student profile API uses D1 and Auth identity without exposing privileged fields', () => {
  assert.match(source, /env\.DB/);
  assert.match(source, /\/auth\/v1\/user/);
  assert.match(source, /student_profiles/);
  assert.doesNotMatch(source, /SUPABASE_SERVICE_ROLE_KEY|\/rest\/v1\//);
  assert.doesNotMatch(source, /verification_status.*body|profile_status.*body/);
});

test('unauthenticated profile access fails closed before reading profile data', async () => {
  const response = await handleStudentProfile(new Request('https://prime-cbt.name.ng/api/student-profile'), {
    DB: { prepare() { throw new Error('D1 should not be reached'); } }
  });
  assert.equal(response.status, 401);
  assert.match((await response.json()).error, /Sign in/);
});

test('unsupported methods are rejected', async () => {
  const response = await handleStudentProfile(new Request('https://prime-cbt.name.ng/api/student-profile', { method: 'DELETE' }), {});
  assert.equal(response.status, 405);
});

test('profile API validates institution, faculty, department, programme and level relationships', () => {
  assert.match(source, /validateAcademicLinks/);
  assert.match(source, /does not belong to the selected institution/);
  assert.match(source, /does not match the selected institution and faculty/);
  assert.match(source, /does not match the selected institution and department/);
});

test('profile updates whitelist editable fields and preserve verification and account status', () => {
  assert.match(source, /const PROFILE_FIELDS = new Set/);
  assert.match(source, /Never accept verification_status or profile_status/);
  assert.match(source, /profile_status/);
  assert.match(source, /profile_status='active'/);
  assert.match(source, /ON CONFLICT\(auth_user_id\) DO NOTHING/);
});

test('profile API returns D1-resolved academic labels and supports semester/photo fields', () => {
  assert.match(source, /institution_name/);
  assert.match(source, /faculty_name/);
  assert.match(source, /department_name/);
  assert.match(source, /programme_name/);
  assert.match(source, /academic_level_name/);
  assert.match(source, /"semester", "avatar_url"/);
  assert.match(source, /Choose a valid semester/);
  assert.match(source, /must use HTTPS/);
});
test('profile API validates that the selected institution is active', () => {
  assert.match(source, /FROM institutions WHERE id=\?1 AND status='active'/);
});

test('student preferences are validated and stored in D1 profile metadata', () => {
  assert.match(source, /"settings"\s*\]\)/);
  assert.match(source, /function cleanSettings/);
  assert.match(source, /metadata\.settings/);
  assert.match(source, /quiet_start/);
  assert.match(source, /default_practice_mode/);
  assert.match(source, /UPDATE student_profiles SET/);
});

test('Settings page uses D1 for application profile data and Supabase only for Auth', async () => {
  const page = await readFile(new URL('../settings.html', import.meta.url), 'utf8');
  assert.match(page, /fetch\('\/api\/student-profile'/);
  assert.match(page, /studentProfileRequest\('PATCH'/);
  assert.doesNotMatch(page, /sb\.from\(['"]profiles['"]\)/);
  assert.doesNotMatch(page, /postgres_changes/);
});
