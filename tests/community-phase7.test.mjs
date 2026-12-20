import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { parseFeed, handleCommunityImage } from '../src/handlers/community-news.mjs';
const read = (path) => readFile(new URL('../' + path, import.meta.url), 'utf8');

test('RSS image extraction supports lazy images, protocol-relative URLs and high-resolution srcsets', () => {
  const source = { host: 'publisher.com', name: 'Publisher', tier: 'publisher' };
  const xml = '<rss><channel>' +
    '<item><title>Student scholarship programme opens</title><link>https://publisher.com/scholarship</link><pubDate>Fri, 18 Dec 2026 10:00:00 GMT</pubDate><description><![CDATA[<img data-src="//cdn.publisher.com/scholarship-cover.jpg" alt="Scholarship">]]></description></item>' +
    '<item><title>University technology challenge</title><link>https://publisher.com/tech-challenge</link><pubDate>Fri, 18 Dec 2026 11:00:00 GMT</pubDate><description><![CDATA[<img srcset="https://cdn.publisher.com/cover-small.jpg 320w, https://cdn.publisher.com/cover-large.jpg 1200w">]]></description></item>' +
    '</channel></rss>';
  const rows = parseFeed(xml, source);
  assert.equal(rows[0].imageUrl, 'https://cdn.publisher.com/scholarship-cover.jpg');
  assert.equal(rows[1].imageUrl, 'https://cdn.publisher.com/cover-large.jpg');
});

test('image proxy accepts publisher-owned image subdomains and follows approved CDN redirects', async () => {
  const originalFetch = globalThis.fetch;
  const requested = [];
  globalThis.fetch = async (url) => {
    requested.push(String(url));
    if (requested.length === 1) return new Response(null, { status: 302, headers: { location: 'https://images.ctfassets.net/prime/cover.webp' } });
    return new Response('image-bytes', { status: 200, headers: { 'content-type': 'image/webp', 'content-length': '11' } });
  };
  try {
    const request = new Request('https://prime-cbt.name.ng/api/community-image?url=' +
      encodeURIComponent('https://cdn.publisher.com/cover.webp') + '&source=' +
      encodeURIComponent('https://publisher.com/story'));
    const response = await handleCommunityImage(request);
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('content-type'), 'image/webp');
    assert.equal(await response.text(), 'image-bytes');
    assert.equal(requested.length, 2);
    assert.match(requested[1], /images\.ctfassets\.net/);
  } finally {
    globalThis.fetch = originalFetch;
  }
});


test('community image proxy accepts the publisher host after validating its source context', async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => new Response('publisher-image', {
    status: 200,
    headers: { 'content-type': 'image/jpeg', 'content-length': '15' }
  });
  try {
    const request = new Request('https://prime-cbt.name.ng/api/community-image?url=' +
      encodeURIComponent('https://publisher.example.org/images/job.jpg') + '&source=' +
      encodeURIComponent('https://publisher.example.org/jobs/role'));
    const response = await handleCommunityImage(request);
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('content-type'), 'image/jpeg');
    assert.equal(await response.text(), 'publisher-image');
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('image enrichment is bounded, skips entries with feed images and backfills older published posts', async () => {
  const sync = await read('src/handlers/community-news.mjs');
  assert.match(sync, /MAX_ARTICLE_IMAGE_LOOKUPS = 8/);
  assert.match(sync, /const missing = items\.filter\(item => !validHttpsImage\(item\.imageUrl, item\.sourceUrl\)/);
  assert.match(sync, /backfillMissingAnnouncementImages\(env\)/);
  assert.match(sync, /Prefer: "count=exact"/);
  assert.match(sync, /method: "HEAD"/);
  assert.ok(sync.includes('order: "created_at.asc"'));
  assert.match(sync, /const batchSize = 48/);
  assert.match(sync, /pageParams\.set\("offset"/);
  assert.match(sync, /pageParams\.set\("limit"/);
  assert.match(sync, /Math\.floor\(Date\.now\(\) \/ 60000\) \* batchSize/);
  assert.match(sync, /backfilledImages/);
  assert.match(sync, /image_url: imageUrl/);
});

test('student announcement experience provides working inline search, category chips, sort and structured details', async () => {
  const js = await read('community.js');
  const html = await read('community.html');
  const css = await read('community.css');
  const reader = await read('community-read.js');
  const readerHtml = await read('community-read.html');
  assert.match(html, /id="announcementSearchInput"/);
  assert.match(html, /id="announcementCategoryChips"/);
  assert.match(html, /id="announcementSortQuick"/);
  assert.match(js, /searchTerm=quickSearch\.value/);
  assert.match(js, /renderQuickCategoryChips/);
  assert.match(js, /selectedCategory=value/);
  assert.match(js, /grant_provider,grant_amount,grant_coverage,grant_industry/);
  assert.match(js, /event_organiser,event_location,event_mode,competition_prize,competition_theme/);
  assert.doesNotMatch(js, /community-primary-link|community-opportunity-meta/);
  assert.match(js, /announcementResultCount/);
  assert.match(css, /community-quick-chip\.is-active/);
  assert.match(css, /community-image-placeholder/);
  assert.match(html, /community\.js\?v=20261221-thumbnail-required-2/);
  assert.match(html, /community\.css\?v=20261220-announcement-thumbnail-cta-fix-1/);
  assert.match(reader, /&source=/);
  assert.match(reader, /strict-origin-when-cross-origin/);
  assert.match(readerHtml, /community-read\.js\?v=20261220-announcement-thumbnail-cta-fix-1/);
});


test('Community feed never renders announcements or events without valid thumbnails', async () => {
  const js = await read('community.js');
  const html = await read('community.html');
  assert.match(js, /function validFeedThumbnail\(value\)/);
  assert.match(js, /if\(!validFeedThumbnail\(item\.image_url\)\)return null/);
  assert.match(js, /\.not\('image_url','is',null\)\.neq\('image_url',''\)/);
  assert.match(js, /prime-community-feed-v9-thumbnail-required:/);
  assert.match(html, /community\.js\?v=20261221-thumbnail-required-2/);
  assert.doesNotMatch(js, /community-primary-link/);
});
