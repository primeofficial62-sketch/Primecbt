import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const [home, worker, serviceWorker, rolloutJs, rolloutCss] = await Promise.all([
  readFile(new URL('../home.html', import.meta.url), 'utf8'),
  readFile(new URL('../src/index.mjs', import.meta.url), 'utf8'),
  readFile(new URL('../sw.js', import.meta.url), 'utf8'),
  readFile(new URL('../theme-rollout.js', import.meta.url), 'utf8'),
  readFile(new URL('../theme-rollout.css', import.meta.url), 'utf8')
]);

test('student portal no longer exposes a light/dark theme toggle', () => {
  assert.doesNotMatch(home, /id="themeToggle"/);
  assert.doesNotMatch(worker, /prime-theme\.css|prime-theme\.js/);
  assert.match(worker, /setAttribute\("data-prime-theme","dark"\)/);
  assert.match(worker, /removeItem\("prime-cbt-theme"\)/);
});

test('existing dark burnt-orange palette remains enabled for the staged student account', () => {
  assert.match(worker, /imodumicheal519@gmail\.com/);
  assert.match(worker, /prime-theme-preview/);
  assert.match(worker, /theme-rollout\.css/);
  assert.match(worker, /theme-rollout\.js/);
  assert.match(rolloutCss, /--bg:#000000!important/);
  assert.match(rolloutCss, /--em:#C65D1E!important/);
  assert.match(rolloutJs, /prime-theme-preview/);
});

test('profile control has no chevron or decorative button background', () => {
  assert.doesNotMatch(home, /class="profile-chevron"/);
  assert.match(home, /\.profile-trigger\{[^}]*background:transparent!important/);
  assert.match(home, /\.profile-trigger:active,[^}]*background:transparent!important/);
  assert.match(home, /profileTrigger\.addEventListener\('click',\s*\(\)\s*=>\s*setProfileDropdown/);
});

test('WhatsApp support keeps its official green', () => {
  assert.match(home, /#25D366|#25d366/);
});

test('service worker cache is refreshed for the dark-only deployment', () => {
  assert.match(serviceWorker, /const VERSION = 'v9-dark-only-no-theme-toggle-20261213'/);
});
