import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const [home, responsive, nav, sw, navCss] = await Promise.all([
  readFile(new URL('../home.html', import.meta.url), 'utf8'),
  readFile(new URL('../responsive.css', import.meta.url), 'utf8'),
  readFile(new URL('../nav.js', import.meta.url), 'utf8'),
  readFile(new URL('../sw.js', import.meta.url), 'utf8'),
  readFile(new URL('../nav.css', import.meta.url), 'utf8')
]);

test('dashboard sizing follows the visible mobile viewport and soft keyboard', () => {
  assert.match(home, /window\.visualViewport && window\.visualViewport\.height > 0/);
  assert.match(home, /window\.visualViewport\.addEventListener\('resize', setAppH/);
  assert.match(home, /window\.addEventListener\('resize', setAppH/);
  assert.match(home, /Math\.round\(visibleHeight\) \+ 'px'/);
});

test('mobile dashboard keeps the main content independently scrollable above the fixed navigation', () => {
  assert.match(responsive, /html body \.app#appRoot > \.page > main\.content[\s\S]*?overflow-y:auto/);
  assert.match(responsive, /html body\.pn-has-bottom main,html body\.pn-has-bottom \.content\{padding-bottom:/);
  assert.match(responsive, /nav\.pn-bottom[\s\S]*?position:fixed/);
});

test('desktop dashboard content remains independently scrollable', () => {
  assert.match(home, /html body \.page>\.content\{[\s\S]*?overflow-y:auto/);
});

test('reduced-motion preference disables floating support and AI launcher animations', () => {
  const block = home.match(/@media\(prefers-reduced-motion:reduce\)\{\s*html body #appRoot \.prime-ai-fab,[\s\S]*?\n\}/);
  assert.ok(block, 'dashboard reduced-motion override must exist');
  assert.match(block[0], /animation:none!important/);
  assert.match(block[0], /transition:none!important/);
  assert.doesNotMatch(block[0], /primeSupportFloat|primeSupportBreathe/);
});

test('navigation does not launch redundant background fetches for every main page', () => {
  assert.doesNotMatch(nav, /PRIME_PREWARM|warmMainSections|scheduleWarm/);
  assert.doesNotMatch(sw, /PRIME_PREWARM/);
  assert.match(nav, /function prefetchDestination\(anchor\)/);
  assert.match(nav, /b\.addEventListener\('pointerover'/);
});

test('service worker version changes when the navigation runtime changes', () => {
  assert.match(sw, /const VERSION = "v129-dashboard-runtime-20261224"/);
});

test('dashboard background enrichment never blocks the first visible paint', () => {
  const start = home.indexOf('const backgroundTasks = [');
  const reveal = home.indexOf("$('appRoot').classList.add('ready')");
  const settleBackground = home.indexOf('Promise.allSettled(backgroundTasks)');
  assert.ok(start >= 0 && reveal > start && settleBackground > reveal);
  assert.match(home.slice(start, reveal), /initAcademicSnapshot\(user, profilePromise\)/);
  assert.match(home.slice(start, reveal), /initLearning\(user\)/);
  assert.match(home.slice(start, reveal), /startNotifications\(user\)/);
});

test('reduced-transparency dashboard selector list is syntactically clean', () => {
  assert.doesNotMatch(home, /\.upcoming-empty,,/);
});
