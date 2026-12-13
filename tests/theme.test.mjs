import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const [home, profile, account, settings, nav, worker, serviceWorker, rolloutJs, rolloutCss] = await Promise.all([
  readFile(new URL('../home.html', import.meta.url), 'utf8'),
  readFile(new URL('../profile.html', import.meta.url), 'utf8'),
  readFile(new URL('../account.html', import.meta.url), 'utf8'),
  readFile(new URL('../settings.html', import.meta.url), 'utf8'),
  readFile(new URL('../nav.css', import.meta.url), 'utf8'),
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

test('dark burnt-orange palette is enabled consistently for every student account', () => {
  assert.match(worker, /classList\.add\("prime-theme-preview"\)/);
  assert.doesNotMatch(worker, /imodumicheal519@gmail\.com/);
  assert.match(worker, /prime-theme-preview/);
  assert.match(worker, /theme-rollout\.css/);
  assert.match(worker, /theme-rollout\.js/);
  assert.match(rolloutCss, /--bg:#000000!important/);
  assert.match(rolloutCss, /--em:#C65D1E!important/);
  assert.match(rolloutJs, /classList\.add\(PREVIEW_CLASS\)/);
  assert.doesNotMatch(rolloutJs, /api\/theme-rollout|rolloutEnabled|accessToken\(/);
});

test('profile control has no chevron or decorative button background', () => {
  assert.doesNotMatch(home, /class="profile-chevron"/);
  assert.match(home, /\.profile-trigger\{[^}]*background:transparent!important/);
  assert.match(home, /\.profile-trigger:active,[^}]*background:transparent!important/);
  assert.match(home, /profileTrigger\.addEventListener\('click',\s*\(\)\s*=>\s*setProfileDropdown/);
});

test('WhatsApp support follows the orange palette and contains no green', () => {
  assert.match(home, /\.wa-fab[^}]*background:#C65D1E/);
  assert.match(home, /\.wa-btn[^}]*background:#C65D1E/);
  assert.doesNotMatch(home, /#25D366|#25d366/);
});

test('service worker cache is refreshed for the dark-only deployment', () => {
  assert.match(serviceWorker, /const VERSION = 'v10-global-orange-black-white-palette-20261213'/);
});


test('profile, account, settings and shared navigation contain no green accent colours', () => {
  for (const source of [profile, account, settings, nav]) {
    assert.equal(source.includes('#31D3A2') || source.includes('#27B98D') || source.includes('#27B58A') || source.includes('rgba(49,211,162'), false);
  }
});

test('profile academic information stays white and uses two columns on mobile', () => {
  assert.ok(profile.includes('.academic-grid{grid-template-columns:repeat(2,minmax(0,1fr))!important}'));
  assert.ok(profile.includes('.role-chip{background:#FFFFFF!important;color:#000000!important'));
  assert.ok(profile.includes('.academic-head h3,.academic-field small,.academic-field strong{color:#FFFFFF!important}'));
  assert.ok(profile.includes('.account-link{background:linear-gradient(120deg,rgba(198,93,30'));
});
