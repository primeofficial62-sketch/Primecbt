import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const read = (name) => fs.readFileSync(path.join(process.cwd(), name), 'utf8');

test('login.html is the only sign-in interface and retains its specified design', () => {
  const login = read('login.html');
  assert.match(login, /Welcome<br><span class="accent">back\.<\/span>/);
  assert.match(login, /Log in to pick up your learning journey right where you left off\./);
  assert.match(login, /auth-prime-cbt-logo\.svg/);
  assert.match(login, /Don't have an account\?\s*<a href="\/signup\.html">Sign Up<\/a>/);
  assert.doesNotMatch(login, /class="switcher"[^>]*role="tablist"/);
  assert.match(login, /Continue with Google/);
  assert.match(login, /id="forgotForm"/);
});

test('old auth.html is a query-and-hash-preserving redirect only', () => {
  const old = read('auth.html');
  assert.match(old, /window\.location\.replace\(destination\)/);
  assert.match(old, /window\.location\.search \+ window\.location\.hash/);
  assert.match(old, /params\.get\('mode'\) === 'register' \? '\/signup\.html' : '\/login\.html'/);
  assert.doesNotMatch(old, /createClient\(|signInWithPassword|signInWithOAuth|signUp\(|resetPasswordForEmail|role="tablist"/);
});

test('all logout, callback, reset and OAuth destinations use login.html', () => {
  const login = read('login.html');
  const signup = read('signup.html');
  const home = read('home.html');
  const nav = read('nav.js');
  const staffRegister = read('staff-register.html');
  assert.match(nav, /const LOGIN_PAGE = '\/login\.html'/);
  assert.match(nav, /location\.replace\(\x60\$\{LOGIN_PAGE\}\?mode=login&logged_out=1\x60\)/);
  assert.match(home, /location\.replace\('\/login\.html\?mode=login&logged_out=1'\)/);
  assert.match(staffRegister, /application_status==='pending'\)\{location\.replace\('staff-pending\.html/);
  assert.doesNotMatch(staffRegister, /application_status==='pending'\)\{await db\.auth\.signOut/);
  for (const page of [login, signup]) {
    assert.doesNotMatch(page, /auth\.html/);
    assert.match(page, /emailRedirectTo: window\.location\.origin \+ '\/login\.html\?mode=login'/);
    assert.match(page, /resetPasswordForEmail\(email, \{ redirectTo: window\.location\.origin \+ '\/login\.html\?mode=reset' \}\)/);
    assert.match(page, /resetPasswordForEmail\(resetEmail, \{ redirectTo: window\.location\.origin \+ '\/login\.html\?mode=reset' \}\)/);
  }
  assert.match(login, /redirectTo: 'https:\/\/prime-cbt\.name\.ng\/login\.html\?oauth=1'/);
  assert.match(signup, /redirectTo: 'https:\/\/prime-cbt\.name\.ng\/login\.html\?oauth=1&source=signup'/);
});

test('PWA launch remains dashboard-first and auth shells stay network-only', () => {
  const manifest = JSON.parse(read('manifest.webmanifest'));
  const sw = read('sw.js');
  const gate = read('maintenance-gate.js');
  assert.equal(manifest.start_url, '/home.html');
  assert.match(sw, /const VERSION = 'v141-single-login-page-20261221'/);
  assert.match(sw, /\['\/auth\.html', '\/login\.html', '\/signup\.html', '\/home\.html', '\/prime-auth\.js'\]/);
  assert.match(gate, /\(auth\|login\|signup\|admin\)/);
});

test('known application routes no longer send users to the old auth page', () => {
  const files = [
    'nav.js','sidebar.js','maintenance-gate.js','profile-gate.js','staff-pending.html','staff-register.html',
    'staff-dashboard.html','my-courses.html','campus-community.js','prime-ai-access.js',
    'ai-assistant-chat.js','ai-learning-tools.html','create-plan.html','progress.html',
    'profile-setup.html','leaderboard.html','my-study-plan.html','course-topics.html',
    'notification.html','answer-review.html','study-activity.html','about.html',
    'funaab-cbt-practice.html','online-exam-practice.html','funaab-past-questions.html',
    'funaab-study-materials.html','material-details.html','results.html','account.html',
    'settings.html','achievements.html','cbt.html','profile.html','home.html','index.html'
  ];
  for (const file of files) assert.doesNotMatch(read(file), /auth\.html/, file);
});

test('logout marker is cleared after boot cleanup and cannot block a later manual login', () => {
  const login = read('login.html');
  assert.match(login, /let explicitLogoutPending = \(\(\) =>/);
  assert.match(login, /explicitLogoutPending = false;/);
  assert.match(login, /searchParams\.delete\('logged_out'\)/);
  assert.match(login, /if \(explicitLogoutPending \|\| routed\) return;/);
});

test('successful email login always completes post-auth navigation', () => {
  const login = read('login.html');
  assert.match(login, /async function routeAfterAuth\(session\)/);
  assert.match(login, /if \(!session\?\.user\?\.id\)/);
  assert.match(login, /Promise\.race\(\[/);
  assert.match(login, /window\.location\.replace\(destination\.startsWith\('\/'\) \? destination : '\/' \+ destination\)/);
  assert.match(login, /post-login routing failed/);
  assert.match(login, /window\.location\.replace\('\/home\.html'\)/);
});

test('manual login waits for auth boot and stale logout cleanup before requesting credentials', () => {
  const login = read('login.html');
  assert.match(login, /let authBootReady = Promise\\.resolve\\(\\);/);
  assert.match(login, /await authBootReady;[\\s\\S]{0,180}signInWithPassword/);
  assert.match(login, /authBootReady = window\\.PrimeAuth\\.waitForInitialSession\\(\\)\\.then/);
  assert.match(login, /explicitLogoutPending = false;/);
});
