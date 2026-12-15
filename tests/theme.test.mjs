import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const [worker, themeJs, unifiedCss, serviceWorker] = await Promise.all([
  readFile(new URL('../src/index.mjs', import.meta.url), 'utf8'),
  readFile(new URL('../prime-theme.js', import.meta.url), 'utf8'),
  readFile(new URL('../prime-unified-theme.css', import.meta.url), 'utf8'),
  readFile(new URL('../sw.js', import.meta.url), 'utf8')
]);

test('Worker injects the unified theme after legacy styles on every HTML route', () => {
  assert.match(worker, /prime-unified-theme\.css\?v=2/);
  assert.match(worker, /const themeStyles = '<link/);
  assert.doesNotMatch(worker, /isWelcomeOrAuth \? ""/);
  assert.match(worker, /meta\\[name="theme-color"\\]/);
  assert.match(worker, /setAttribute\("content", "#050B1A"\)/);
  assert.match(worker, /meta\\[name="color-scheme"\\]/);
});

test('all routes are locked to dark mode and cannot restore a light palette', () => {
  assert.match(worker, /setAttribute\("data-prime-theme","dark"\)/);
  assert.match(themeJs, /setAttribute\('data-prime-theme','dark'\)/);
  assert.match(themeJs, /localStorage\.setItem\(KEY,'dark'\)/);
  assert.doesNotMatch(themeJs, /Switch to light mode|Switch to dark mode/);
});

test('unified theme uses deep navy surfaces and emerald-teal accents only', () => {
  for (const token of ['#050B1A','#0B1530','#10182B','#142038','#20304E','#00E5B0','#00C99B','#FFFFFF']) {
    assert.ok(unifiedCss.includes(token), 'missing theme token '+token);
  }
  for (const legacy of ['#C65D1E','#A94B16','#E07839','#E58A50','#0D0D0D','#000000']) {
    assert.equal(unifiedCss.includes(legacy), false, 'legacy colour remains: '+legacy);
  }
  assert.match(unifiedCss, /body \* \{ color:#FFFFFF !important; background-color:transparent !important; \}/);
  assert.match(unifiedCss, /\.theme-toggle\) \{ display:none/);
});

test('service worker cache is refreshed for the unified theme deployment', () => {
  assert.match(serviceWorker, /const VERSION = 'v66-sitewide-navy-emerald-20261215'/);
});
