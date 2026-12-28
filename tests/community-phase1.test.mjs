import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const read = (path) => readFile(new URL('../' + path, import.meta.url), 'utf8');

test('shared navigation uses Community instead of AI Tutor and keeps five destinations', async () => {
  const nav = await read('nav.js');
  assert.match(nav, /\['community\.html', 'Community', I\.community\]/);
  assert.match(nav, /\['community\.html', 'Community'\]/);
  assert.doesNotMatch(nav, /\['ai-tutor\.html', 'AI Tutor'/);
  assert.match(nav, /oldTutorItem\.href = 'community\.html'/);
  assert.ok(nav.includes("const here = pathLeaf.includes('.') ? pathLeaf : `${pathLeaf}.html`;"));
});

test('Home retains the separate floating AI Tutor launcher and WhatsApp support', async () => {
  const home = await read('home.html');
  assert.match(home, /id="primeAiFab" href="\/ai-tutor\.html"/);
  assert.match(home, /class="wa-fab"/);
  assert.match(home, /href="community\.html" class="menu-link">Community/);
});

test('Community provides all six horizontal navigation tabs and Phase 1 controls', async () => {
  const html = await read('community.html');
  for (const tab of ['all', 'school', 'network', 'opportunities', 'events', 'saved']) {
    assert.match(html, new RegExp('data-tab="' + tab + '"'));
  }
  assert.match(html, /id="openSearch"/);
  assert.doesNotMatch(html, /id="openNotifications"/); // Community bell was intentionally removed; notifications remain in the shared centre.
  assert.doesNotMatch(html, /id="refreshFeed"|class="community-refresh"/);
  assert.match((await read('community.js')), /dy>90&&Math\.abs\(dx\)<55/);
  assert.match(html, /id="feedLoading"/);
  assert.match(html, /id="feedEmpty"/);
});

test('Community client checks PRIME CBT authentication and never inserts mock feed posts', async () => {
  const js = await read('community.js');
  assert.match(js, /db\.auth\.getSession\(\)/);
  assert.match(js, /auth\.html\?mode=login/);
  assert.doesNotMatch(js, /from\('connect_campus_posts'\)\.insert/i);
  assert.match(js, /from\('connect_campus_post_comments'\)\.insert\(row\)/);
});

test('service worker rotates static caches without redundant page prewarming', async () => {
  const sw = await read('sw.js');
  assert.match(sw, /const VERSION = ["']v[0-9]+-[a-z0-9-]+["']/);
  assert.match(sw, /prime-static-v133-cbt-navigation-resilience/);
  assert.match(sw, /prime-offline-\$\{VERSION\}/);
  assert.doesNotMatch(sw, /PRIME_PREWARM/);
});
