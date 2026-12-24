import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const [home, responsive, nav, sw, navCss, homeCss] = await Promise.all([
  readFile(new URL('../home.html', import.meta.url), 'utf8'),
  readFile(new URL('../responsive.css', import.meta.url), 'utf8'),
  readFile(new URL('../nav.js', import.meta.url), 'utf8'),
  readFile(new URL('../sw.js', import.meta.url), 'utf8'),
  readFile(new URL('../nav.css', import.meta.url), 'utf8'),
  Promise.all([
    readFile(new URL('../assets/phase4-home-inline-1.css', import.meta.url), 'utf8'),
    readFile(new URL('../assets/phase4-home-inline-2.css', import.meta.url), 'utf8'),
    readFile(new URL('../assets/phase4-home-inline-3.css', import.meta.url), 'utf8')
  ]).then(parts => parts.join('\\n'))
]);
const homeSource = home + '\\n' + homeCss;

test('dashboard sizing follows the visible mobile viewport and soft keyboard', () => {
  assert.match(home, /window\.visualViewport && window\.visualViewport\.height > 0/);
  assert.match(home, /window\.visualViewport\.addEventListener\('resize', setAppH/);
  assert.match(home, /window\.addEventListener\('resize', setAppH/);
  assert.match(home, /Math\.round\(visibleHeight\) \+ 'px'/);
});

test('mobile dashboard keeps the main content independently scrollable above the fixed navigation', () => {
  assert.match(homeSource, /html body \.app#appRoot > \.page > main\.content[\s\S]*?overflow-y:\s*auto/);
  assert.match(navCss, /html body\.pn-has-bottom main,[\s\S]*?padding-bottom:calc\(72px/);
  assert.match(navCss, /nav\.pn-bottom[\s\S]*?position:fixed/);
});

test('desktop dashboard content remains independently scrollable', () => {
  assert.match(homeSource, /html body \.page>\.content\{[\s\S]*?overflow-y:auto/);
});

test('reduced-motion preference disables floating support and AI launcher animations', () => {
  const block = homeSource.match(/@media\(prefers-reduced-motion:reduce\)\{\s*html body #appRoot \.prime-ai-fab,[\s\S]*?\n\}/);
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
  assert.match(sw, /const VERSION = "v130-app-performance-20261224"/);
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
  assert.doesNotMatch(homeSource, /,,/);
});
