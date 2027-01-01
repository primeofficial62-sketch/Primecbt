import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const [migration, practice] = await Promise.all([
  readFile(new URL('../supabase/migrations/20261224200000_prime_release_rpc_privileges.sql', import.meta.url), 'utf8'),
  readFile(new URL('../practice.html', import.meta.url), 'utf8')
]);

test('course and Premium configuration RPCs are not callable by anonymous clients', () => {
  for (const signature of [
    'public.get_course_topics(text)',
    'public.get_topic_questions(text, text)',
    'public.pro_mode()'
  ]) {
    const escaped = signature.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    assert.match(migration, new RegExp('revoke all on function ' + escaped + ' from public, anon', 'i'));
    assert.match(migration, new RegExp('grant execute on function ' + escaped + ' to authenticated, service_role', 'i'));
  }
});

test('anonymous entry points remain intentionally available and are not revoked by this migration', () => {
  assert.doesNotMatch(migration, /revoke[^;]*public\.site_access\(/i);
  assert.doesNotMatch(migration, /revoke[^;]*public\.connect_public_invite_preview\(/i);
});

test('practice authenticates the student before requesting course topics', () => {
  assert.match(practice, /if \(!sb \|\| authError \|\| !currentUser \|\| !academicAccessToken\) throw new Error\('Please sign in again to load your practice courses\.'\)/);
  assert.match(practice, /fetchAcademicApi\('\/api\/academic-courses\?course_id='/);
  assert.doesNotMatch(practice, /sb\.from\(/);
  assert.doesNotMatch(practice, /sb\.rpc\(/);
});
