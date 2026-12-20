import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const read = (path) => readFile(new URL('../' + path, import.meta.url), 'utf8');

test('Community Phase 2 loads only published campus posts and upcoming events', async () => {
  const js = await read('community.js');
  assert.match(js, /from\('connect_campus_posts'\)/);
  assert.match(js, /from\('connect_campus_events'\)/);
  assert.match(js, /eq\('is_published',true\)/);
  assert.match(js, /or\('starts_at\.is\.null,starts_at\.gte\.'\+now\)/);
  assert.match(js, /order\('created_at'/);
  assert.match(js, /order\('starts_at'/);
});

test('Community Phase 2 refreshes published content from Supabase Realtime', async () => {
  const js = await read('community.js');
  assert.match(js, /postgres_changes/);
  assert.match(js, /prime-community-live-social/);
  assert.match(js, /async function refreshFeed\(/);
});

test('Community Phase 2 renders content safely and supports live search', async () => {
  const js = await read('community.js');
  assert.match(js, /textContent=String\(value/);
  assert.match(js, /communitySearchInput.*addEventListener\('input'/);
  assert.match(js, /registration_url/);
  assert.match(js, /noopener noreferrer/);
  assert.doesNotMatch(js, /from\('connect_campus_posts'\)\.insert/i);
  assert.match(js, /from\('connect_campus_post_comments'\)\.insert\(row\)/);
});

test('Community page loads versioned Phase 2 feed assets', async () => {
  const html = await read('community.html');
  assert.match(html, /community\.js\?v=20261220-announcement-thumbnail-cta-fix-1/);
  assert.match(html, /community\.css\?v=20261220-announcement-thumbnail-cta-fix-1/);
  assert.match(html, /id="feedList"/);
});

test('Campus event and live-class optional timestamps are normalized before database writes', async () => {
  const admin = await read('admin/admin.html');
  assert.match(admin, /if \(f\.key === 'starts_at' \|\| f\.key === 'ends_at'\)/);
  assert.match(admin, /if \(val === ''\)\s*\{\s*val = null;/);
  assert.match(admin, /new Date\(val\)/);
  assert.match(admin, /parsedTimestamp\.toISOString\(\)/);
  assert.match(admin, /leave it blank\./);
});
