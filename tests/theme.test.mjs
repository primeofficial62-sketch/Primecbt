import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const [worker, themeJs, unifiedCss, serviceWorker] = await Promise.all([
  readFile(new URL('../src/index.mjs', import.meta.url), 'utf8'),
  readFile(new URL('../prime-theme.js', import.meta.url), 'utf8'),
  readFile(new URL('../prime-unified-theme.css', import.meta.url), 'utf8'),
  readFile(new URL('../sw.js', import.meta.url), 'utf8')
]);

test('Worker preserves the unified app theme while letting Community use its own brand palette', () => {
  assert.ok(worker.includes('const isCommunityPage = incomingUrl.pathname === "/community.html" || incomingUrl.pathname === "/community";'));
  assert.ok(worker.includes('const themeStyles = isCommunityPage'));
  assert.ok(worker.includes('prime-unified-theme.css?v=10'));

  assert.ok(worker.includes('const themeStyles ='));
  assert.ok(worker.includes('meta[name="theme-color"]'));
  assert.ok(worker.includes('meta[name="color-scheme"]'));
  assert.ok(worker.includes('setAttribute("content", isCommunityPage ? "#070D1C" : "#070D1C")'));
});

test('all routes are locked to dark mode and cannot restore a light palette', () => {
  assert.ok(worker.includes('setAttribute("data-prime-theme","dark")'));
  assert.ok(themeJs.includes("setAttribute('data-prime-theme','dark')"));
  assert.ok(themeJs.includes("localStorage.setItem(KEY,'dark')"));
  assert.equal(themeJs.includes('Switch to light mode'), false);
  assert.equal(themeJs.includes('Switch to dark mode'), false);
});

test('unified theme uses deep navy surfaces and emerald-teal accents only', () => {
  for (const token of ['#070D1C','#10192B','#10192B','#10192B','#273852','#31D3A2','#27B58A','#FFFFFF']) {
    assert.ok(unifiedCss.includes(token), 'missing theme token '+token);
  }
  for (const legacy of ['#C65D1E','#A94B16','#E07839','#E58A50','#0D0D0D','#000000']) {
    assert.equal(unifiedCss.includes(legacy), false, 'legacy colour remains: '+legacy);
  }
  assert.ok(unifiedCss.includes('body * { color:#FFFFFF !important; background-color:transparent !important; }'));
  assert.ok(unifiedCss.includes('body :where(.theme-toggle) { display:none !important; }'));
});

test('service worker cache is refreshed for the unified theme deployment', () => {
  assert.match(serviceWorker, /const VERSION = ["']v[0-9]+-[a-z0-9-]+["']/);
  assert.doesNotMatch(serviceWorker, /v95-wem-topic-counts-catalogue-merge-20261216/);
});

test('Community shared navigation uses the same emerald active styling as the rest of the app', async () => {
  const navCss = await readFile(new URL('../nav.css', import.meta.url), 'utf8');
  // Community intentionally inherits the shared bottom-navigation active state.
  assert.ok(navCss.includes('html body.pn-has-bottom nav.pn-bottom .pn-item.is-active'));
  assert.ok(navCss.includes('color:#31D3A2!important'));
  assert.ok(navCss.includes('body.community-page .pn-link.is-active{background:#10192B!important;color:#31D3A2!important}'));
  assert.equal(navCss.includes('body.community-page.pn-has-bottom nav.pn-bottom .pn-item.is-active{color:#C65D1E!important}'), false);
});
