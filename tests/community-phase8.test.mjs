import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
const read = (path) => readFile(new URL('../' + path, import.meta.url), 'utf8');

test('Phase 8 metrics endpoint is permission-gated and returns aggregate operational health only', async () => {
  const api = await read('api/admin.js');
  assert.match(api, /announcement_intelligence_metrics:'announcement-logs_view'/);
  assert.match(api, /async announcement_intelligence_metrics\(req\)/);
  assert.match(api, /await requireAuth\(req\)/);
  assert.match(api, /safeCount\('community_opportunity_sources'/);
  assert.match(api, /safeCount\('connect_campus_posts'/);
  assert.match(api, /published: \{external_total:publishedExternal,verified:verifiedPublished,unverified:unverifiedPublished,missing_images:missingImages\}/);
  assert.match(api, /lifecycle: \{expired_jobs_not_closed:expiredJobs,expired_offers_not_closed:expiredOffers,deadlines_within_three_days:closingSoon\}/);
  assert.match(api, /stale_run:staleRun/);
  assert.match(api, /categories: categoryCounts/);
});

test('Phase 8 control centre displays source, moderation, image, deadline and collection diagnostics', async () => {
  const admin = await read('admin/admin.html');
  assert.match(admin, /api\('announcement_intelligence_metrics'/);
  assert.match(admin, /Published opportunities/);
  assert.match(admin, /Missing publisher images/);
  assert.match(admin, /Published category distribution/);
  assert.match(admin, /Collection run needs attention/);
  assert.match(admin, /Moderation backlog/);
  assert.match(admin, /Image coverage/);
  assert.match(admin, /Recent collection history/);
});

test('Phase 8 preserves the approved student taxonomy and does not add a manual broad collector trigger', async () => {
  const admin = await read('admin/admin.html');
  const categories = ['Scholarships & Grants','Grant','Job Vacancies','Tech','Competitions','Events & Programmes','Deals & Bonanzas','Education News'];
  categories.forEach(category => assert.ok(admin.includes(category)));
  assert.doesNotMatch(admin, /data-action=["']run_all_news_sources["']/);
});
