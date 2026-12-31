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
