import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
const read = (path) => readFile(new URL(path, import.meta.url), 'utf8');

test('Student Network uses paginated privacy-safe directory and connection sections', async () => {
  const js = await read('../community.js');
  assert.match(js, /prime_community_student_directory/);
  assert.match(js, /p_kind==='students'/);
  assert.match(js, /networkProfileCard\(row,'discover'\)/);
  assert.match(js, /prime_community_public_profiles/);
  assert.match(js, /networkView='discover'/);
  assert.match(js, /\['discover','Discover'\],\['incoming','Incoming'\],\['sent','Sent'\],\['connected','Connected'\]/);
  assert.match(js, /Load more students/);
  assert.doesNotMatch(js, /from\(['"]student_public_profiles['"]\)/);
});

test('public student profiles show published activity and respect profile visibility settings', async () => {
  const profile = await read('../student-profile.js');
  const page = await read('../student-profile.html');
  assert.match(profile, /prime_community_public_profiles/);
  assert.match(profile, /connect_campus_posts/);
  assert.match(profile, /connect_campus_events/);
  assert.match(profile, /profile\.show_activity/);
  assert.match(page, /profileActivity/);
});

test('students can control discoverability, academic details, bio and activity visibility', async () => {
  const js = await read('../community-profile-settings.js');
  const html = await read('../community-profile-settings.html');
  assert.match(js, /is_visible/);
  assert.match(js, /show_academic_details/);
  assert.match(js, /show_activity/);
  assert.match(js, /show_bio/);
  assert.match(html, /id="visible"/);
  assert.match(html, /id="academic"/);
  assert.match(html, /id="activity"/);
  assert.match(html, /id="bioVisible"/);
  assert.match(js, /preferred_job_types/);
  assert.match(js, /deadline_reminders/);
  assert.match(html, /id="locationState"/);
  assert.match(html, /data-interest=/);
  assert.match(html, /data-job-type=/);
});

test('public profile projection is RLS protected and public RPCs require authenticated callers', async () => {
  const migration = await read('../supabase/migrations/20261218130000_prime_community_phase6_secure_profile_rpcs.sql');
  const searchGuard = await read('../supabase/migrations/20261218140000_prime_community_phase6_private_field_search_guard.sql');
  const connections = await read('../supabase/migrations/20261218150000_prime_community_phase6_connection_profile_visibility.sql');
  assert.match(migration, /community_student_profiles_owner_read/);
  assert.match(migration, /security definer/);
  assert.match(migration, /auth\.uid\(\) is not null/);
  assert.match(migration, /revoke all on function public\.prime_community_public_profiles\(uuid\[\]\) from public,anon,authenticated/i);
  assert.match(migration, /grant execute on function public\.prime_community_public_profiles\(uuid\[\]\) to authenticated/i);
  assert.match(searchGuard, /s\.show_academic_details/);
  assert.match(searchGuard, /s\.show_bio/);
  assert.match(connections, /community_connections/);
});

test('Phase 6 gates new feed ingestion on verified sources and displays trust and expiry status', async () => {
  const collector = await read('../src/handlers/community-news.mjs');
  const client = await read('../community.js');
  const html = await read('../community.html');
  const css = await read('../community.css');
  const migration = await read('../supabase/migrations/20261219010000_prime_community_phase6_verification_lifecycle.sql');
  assert.match(collector, /verification_status=eq\.verified/);
  assert.match(collector, /sourceVerified: verified/);
  assert.match(client, /community-source-verified/);
  assert.match(client, /Verified source/);
  assert.match(client, /Publisher source/);
  assert.match(client, /item\.application_deadline&&new Date\(item\.application_deadline/);
  assert.match(client, /item\.offer_valid_until&&new Date\(item\.offer_valid_until/);
  assert.match(css, /\.community-source-verified/);
  assert.match(html, /announcement-thumbnail-cta-fix-1/);
  assert.match(migration, /sourceVerified/);
  assert.match(migration, /prime-community-opportunity-lifecycle/);
});
