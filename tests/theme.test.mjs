import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const [home, profile, account, settings, nav, worker, serviceWorker, rolloutJs, rolloutCss, themeCss, themeJs] = await Promise.all([
  readFile(new URL('../home.html', import.meta.url), 'utf8'),
  readFile(new URL('../profile.html', import.meta.url), 'utf8'),
  readFile(new URL('../account.html', import.meta.url), 'utf8'),
  readFile(new URL('../settings.html', import.meta.url), 'utf8'),
  readFile(new URL('../nav.css', import.meta.url), 'utf8'),
  readFile(new URL('../src/index.mjs', import.meta.url), 'utf8'),
  readFile(new URL('../sw.js', import.meta.url), 'utf8'),
  readFile(new URL('../theme-rollout.js', import.meta.url), 'utf8'),
  readFile(new URL('../theme-rollout.css', import.meta.url), 'utf8'),
  readFile(new URL('../prime-theme.css', import.meta.url), 'utf8'),
  readFile(new URL('../prime-theme.js', import.meta.url), 'utf8')
]);

test('home exposes the shared dark/light theme switch and worker loads persistent theme assets', () => {
  assert.match(home, /id="themeToggle"/);
  assert.match(home, /class="icon-btn theme-toggle"/);
  assert.match(worker, /prime-theme\.css\?v=5/);
  assert.match(worker, /prime-theme\.js\?v=5/);
  assert.match(worker, /localStorage\.getItem\("prime-cbt-theme"\)/);
  assert.doesNotMatch(worker, /removeItem\("prime-cbt-theme"\)/);
  assert.doesNotMatch(worker, /setAttribute\("data-prime-theme","dark"\)/);
});

test('light mode uses the approved PRIME CBT palette and dark mode remains available', () => {
  for (const token of ['#F7F7F7','#FFFFFF','#F1F1F1','#111111','#555555','#6B7280','#C65D1E','#FDE8D7','#C65D1E','#C65D1E','#EAEAEA','#E5E5E5','#FFF7ED','#25D366','#A94B16']) {
    assert.ok(themeCss.includes(token), 'missing light theme token '+token);
  }
  assert.match(themeCss, /html\[data-prime-theme="dark"\]/);
  assert.match(themeJs, /prime-cbt-theme/);
  assert.match(themeJs, /Switch to light mode/);
  assert.match(themeJs, /Switch to dark mode/);
});

test('theme selection persists across pages without dark rollout overriding light mode', () => {
  assert.match(rolloutJs, /classList\.toggle\(PREVIEW_CLASS, isDark\)/);
  assert.match(rolloutJs, /prime:theme-change/);
  assert.doesNotMatch(rolloutJs, /localStorage\.removeItem|setAttribute\("data-prime-theme","dark"\)/);
});

test('profile control has no chevron or decorative button background', () => {
  assert.doesNotMatch(home, /class="profile-chevron"/);
  assert.match(home, /\.profile-trigger\{[^}]*background:transparent!important/);
  assert.match(home, /\.profile-trigger:active,[^}]*background:transparent!important/);
  assert.match(home, /profileTrigger\.addEventListener\('click',\s*\(\)\s*=>\s*setProfileDropdown/);
});

test('WhatsApp support retains its specified official green in both themes', () => {
  assert.ok(themeCss.includes('html[data-prime-theme] body .wa-fab,html[data-prime-theme] body .wa-btn{background:#25D366!important'));
  assert.ok(themeCss.includes('html[data-prime-theme="light"] body .wa-fab'));
});

test('service worker cache is refreshed for the dark-only deployment', () => {
  assert.match(serviceWorker, /const VERSION = 'v62-auth-primary-button-resting-glass-20261215'/);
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


test('welcome and study planner routes receive the persistent PRIME theme', async () => {
  const landing = await readFile(new URL('../index.html', import.meta.url), 'utf8');
  const planner = await readFile(new URL('../my-study-plan.html', import.meta.url), 'utf8');
  const createPlan = await readFile(new URL('../create-plan.html', import.meta.url), 'utf8');
  assert.ok(rolloutJs.includes("'/','/index.html','/create-plan.html','/my-study-plan.html'"));
  assert.match(landing, /meta name="theme-color" content="#050B1A"/);
  assert.match(landing, /imageEls\[next\]\.loading='eager'/);
  assert.doesNotMatch(landing, /imageEls\.forEach\(function\(img\)\{\s*img\.loading='eager'/);
  assert.match(planner, /meta name="theme-color" content="#000000"/);
  assert.match(createPlan, /meta name="theme-color" content="#000000"/);
});

test('legacy student pages use the burnt-orange theme overrides', () => {
  assert.ok(rolloutJs.includes("'/create-plan.html'"));
  assert.ok(rolloutJs.includes("'/my-study-plan.html'"));
  assert.match(rolloutCss, /\.ai-input-form:focus-within/);
  assert.match(rolloutCss, /#C65D1E/);
});


test('core student pages contain no legacy green or navy theme tokens', async () => {
  const files = ['index.html','home.html','my-courses.html','ai-assistant.html','create-plan.html','profile-setup.html','my-study-plan.html','profile.html'];
  const sources = await Promise.all(files.map(path => readFile(new URL('../'+path, import.meta.url), 'utf8')));
  for (const source of sources) {
    assert.doesNotMatch(source, /#31D3A2|#10b981|rgba\(49,\s*211,\s*162|rgba\(16,\s*185,\s*129/i);
  }
});


test('authentication, public information and study activity pages are included in theme rollout', () => {
  for (const path of ['/auth.html','/login.html','/signup.html','/about','/founder/micheal-aliu','/legal.html','/study-activity.html']) {
    assert.ok(rolloutJs.includes("'" + path + "'"), 'missing theme route '+path);
  }
  assert.match(rolloutCss, /\.pcpr-btn/);
  assert.match(rolloutCss, /\.sm-link\.active/);
});
