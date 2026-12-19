import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const read = (path) => readFile(new URL('../' + path, import.meta.url), 'utf8');

test('Phase 2 source registry is a real admin-managed collection source', async () => {
  const admin = await read('admin/admin.html');
  const api = await read('api/admin.js');
  const collector = await read('src/handlers/community-news.mjs');
  assert.match(admin, /id: 'announcement-sources'[\s\S]*?table: 'community_opportunity_sources'/);
  assert.match(admin, /noun: 'source'/);
  assert.match(admin, /Test feed/);
  assert.match(admin, /Verify source/);
  assert.match(admin, /Pause source/);
  assert.match(admin, /Resume source/);
  assert.match(admin, /Test next 12 active feeds/);
  assert.match(admin, /filter: \{ key: 'is_active'/);
  assert.match(api, /async community_source_probe\(/);
  assert.match(api, /async community_source_verify\(/);
  assert.match(api, /async community_sources_probe_batch\(/);
  assert.match(api, /'community_sources_probe_batch'/);
  assert.match(api, /verification_status: 'verified'/);
  assert.match(collector, /community_opportunity_sources\?select=/);
  assert.match(collector, /is_active=eq\.true/);
  assert.match(collector, /verification_status=eq\.verified/);
});

test('Source verification requires a successful feed probe with entries', async () => {
  const api = await read('api/admin.js');
  const verify = api.slice(api.indexOf('async community_source_verify'), api.indexOf('async community_sources_probe_batch'));
  assert.match(verify, /last_http_status/);
  assert.match(verify, /last_items_found/);
  assert.match(verify, /Test this feed successfully before marking the source verified/);
  assert.match(verify, /verified_at/);
});

test('Batch source health check is bounded and persists per-source diagnostics', async () => {
  const api = await read('api/admin.js');
  const batch = api.slice(api.indexOf('async community_sources_probe_batch'), api.indexOf('async community_rejected_restore'));
  assert.match(batch, /limit=100/);
  assert.match(batch, /slice\\(0,12\\)/);
  assert.match(batch, /communityProbeCooldown/);
  assert.match(batch, /countSafeFeedEntries\\(xml\\)/);
  assert.match(batch, /cooldownSkipped/);
  assert.match(batch, /length: 4/);
  assert.match(batch, /AbortSignal\.timeout\(9000\)/);
  assert.match(batch, /last_http_status/);
  assert.match(batch, /last_items_found/);
  assert.match(batch, /last_error/);
  assert.match(batch, /healthy:/);
  assert.match(batch, /failed:/);
});
