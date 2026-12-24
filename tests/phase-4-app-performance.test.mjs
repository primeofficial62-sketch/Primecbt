import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const sw = await readFile(new URL('../sw.js', import.meta.url), 'utf8');
const home = await readFile(new URL('../home.html', import.meta.url), 'utf8');
const index = await readFile(new URL('../index.html', import.meta.url), 'utf8');
const nav = await readFile(new URL('../nav.js', import.meta.url), 'utf8');

test('static assets use bounded stale-while-revalidate caching', () => {
  assert.match(sw, /staleWhileRevalidate\(request, STATIC_CACHE, MAX_STATIC_ASSETS\)/);
  assert.match(sw, /const MAX_STATIC_ASSETS = 240/);
  assert.match(sw, /assetRequests\.has\(key\)/);
  assert.match(sw, /response\.clone\(\)/);
});

test('private, authenticated and non-cacheable responses are never stored', () => {
  assert.match(sw, /request\.headers\.has\("authorization"\)/);
  assert.match(sw, /request\.headers\.has\("cookie"\)/);
  assert.match(sw, /no-store|private/);
  assert.match(sw, /delete\(request\)/);
  assert.match(sw, /set-cookie/);
  assert.match(sw, /vary\.split\(","\)/);
});

test('HTML navigation and API responses always bypass persistent page caching', () => {
  assert.match(sw, /url\.pathname\.startsWith\("\/api\/"\)\) return/);
  assert.match(sw, /request\.mode === "navigate"/);
  assert.match(sw, /cache: "no-store"/);
  assert.doesNotMatch(sw, /cache\.put\(request, response\.clone\(\)\)[\s\S]{0,80}request\.mode === "navigate"/);
});

test('the service worker runtime version rotates with the cache policy', () => {
  assert.match(sw, /v130-app-performance-20261224/);
  assert.match(sw, /prime-static-\$\{VERSION\}/);
});

test('home keeps authentication and premium startup scripts ordered and synchronous', () => {
  assert.match(home, /prime-auth\.js[\s\S]*?profile-gate\.js/);
  assert.match(home, /supabase-js@2\.45\.4/);
  assert.match(home, /maintenance-gate\.js" defer/);
  assert.match(home, /profile-reminder\.js" defer/);
});

test('welcome and dashboard pages retain a system-font fallback', () => {
  assert.match(home, /Inter,system-ui,sans-serif/);
  assert.match(index, /system-ui,sans-serif/);
});

test('navigation prefetch remains intent-driven and avoids eager page sweeps', () => {
  assert.match(nav, /prefetchDestination/);
  assert.doesNotMatch(nav, /PRIME_PREWARM|warmMainSections|scheduleWarm/);
});
