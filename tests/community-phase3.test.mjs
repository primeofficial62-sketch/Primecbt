import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const read = (path) => readFile(new URL('../' + path, import.meta.url), 'utf8');

test('Community Phase 3 loads audience metadata and relies on RLS for institution isolation', async () => {
  const js = await read('community.js');
  assert.match(js, /audience_scope,school_id,source_tag,content_tags/);
  assert.match(js, /from\('profiles'\)\.select\('school_id'\)/);
  assert.match(js, /item\.audience_scope==='global'/);
  assert.match(js, /Array\.isArray\(item\.content_tags\)/);
  assert.match(js, /selectedCategory/);
  assert.match(js, /selectedTag/);
  assert.match(js, /loadCommunityCategories/);
  assert.match(js, /String\(item\.school_id\|\|''\)===String\(mySchoolId\|\|''\)/);
  const migration = await read('supabase/migrations/20261217120000_community_phase3_school_audience_and_tags.sql');
  assert.match(migration, /Students see global and own school campus posts/);
  assert.match(migration, /Students see global and own school campus events/);
  assert.match(migration, /audience_scope = 'school'/);
  assert.match(migration, /auth\.uid\(\)/);
  assert.match(migration, /drop policy if exists "Published campus posts are visible"/);
  const lockMigration = await read('supabase/migrations/20261217130000_lock_student_school_assignment_after_setup.sql');
  assert.match(lockMigration, /old\.school_id is not null/);
  assert.match(lockMigration, /current_user = 'authenticated'/);
  assert.match(lockMigration, /new\.school_id is distinct from old\.school_id/);
});

test('Community Phase 3 exposes source and content tags and institution targeting in admin publishing', async () => {
  const admin = await read('admin/admin.html');
  const api = await read('api/admin.js');
  assert.match(admin, /Source \/ publisher tag/);
  assert.match(admin, /Content tags \(comma-separated\)/);
  assert.match(admin, /community-categories/);
  assert.match(admin, /lookup: 'community_categories'/);
  assert.match(admin, /Global — all institutions/);
  assert.match(admin, /One institution only/);
  assert.match(admin, /Required only when audience is One institution/);
  assert.match(admin, /data\.audience_scope === 'school'/);
  assert.match(api, /'audience_scope','school_id','source_tag','content_tags'/);
  assert.match(api, /has\('campus-feed_add'\).*has\('campus-events_edit'\)/);
});

test('Community Phase 3 keeps the directory-backed school selector and versioned assets', async () => {
  const admin = await read('admin/admin.html');
  const html = await read('community.html');
  assert.match(admin, /lookup: 'schools', lookupLabel: 'name'/);
  assert.match(html, /community\.js\?v=20261224-community-client-2/);
  assert.match(html, /community\.css\?v=20261224-community-post-modal-hidden-7/);
  assert.match(html, /communityCategoryFilter/);
  assert.match(html, /communityTagFilter/);
  const setup = await read('profile-setup.html');
  assert.match(setup, /institution_id: getId\('school'\)/);
  assert.match(setup, /programme_id: getId\('programme'\)/);
  assert.doesNotMatch(setup, /school_id: getId\('school'\)/);
  const account = await read('account.html');
  assert.match(account, /schoolSelect/);
  assert.match(account, /institution_id=state\.profile\.institution_id\|\|el\.schoolSelect\.value/);
  assert.match(account, /\/api\/student-profile/);
  const categoryMigration = await read('supabase/migrations/20261217050454_community_category_slug_immutable.sql');
  assert.match(categoryMigration, /prevent_community_category_slug_change/);
});
