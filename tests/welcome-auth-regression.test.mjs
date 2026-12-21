import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const authPages = ['login.html', 'signup.html'];

test('Welcome page preserves reduced-motion and visibility-aware slideshow behaviour', () => {
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  assert.match(html, /prefers-reduced-motion: reduce/);
  assert.match(html, /document\.addEventListener\('visibilitychange'/);
  assert.match(html, /if\(document\.hidden\)stopSlideshow\(\)/);
  assert.match(html, /if\(slideshowPaused\)stopSlideshow\(\)/);
  assert.match(html, /function showAccountChoices\(shouldFocus\)\{\s*stopSlideshow\(\)/);
  assert.match(html, /if\(!slideshowPaused\)preloadNextImage\(active\)/);
  assert.match(html, /primeWelcomeMenuButton/);
  assert.match(html, /aria-expanded/);
});

test('legacy auth route forwards all query and hash state to login.html', () => {
  const legacy = fs.readFileSync(path.join(root, 'auth.html'), 'utf8');
  assert.match(legacy, /window\.location\.replace\(destination\)/);
  assert.match(legacy, /window\.location\.search \+ window\.location\.hash/);
  assert.doesNotMatch(legacy, /id="switcher"|role="tablist"|panel-login|panel-register/);
});

test('all Auth entry points use the same persistent Supabase client', () => {
  const shared = fs.readFileSync(path.join(root, 'prime-auth.js'), 'utf8');
  assert.match(shared, /persistSession: true/);
  assert.match(shared, /autoRefreshToken: true/);
  assert.match(shared, /storage: w\.localStorage/);
  assert.match(shared, /flowType: 'pkce'/);
  for (const page of authPages) {
    const html = fs.readFileSync(path.join(root, page), 'utf8');
    assert.match(html, /src="\/prime-auth\.js\?v=20261221-shared-auth"/, page);
    assert.match(html, /window\.PrimeAuth\.client/, page);
    assert.doesNotMatch(html, /window\.supabase\.createClient\(SUPABASE_URL, SUPABASE_KEY/, page);
    assert.match(html, /waitForInitialSession\(\)/, page);
    assert.doesNotMatch(html, /setTimeout\(\(\) => routeAfterAuth\(/, page);
  }
  const dashboard = fs.readFileSync(path.join(root, 'home.html'), 'utf8');
  assert.match(dashboard, /window\.PrimeAuth\.client/);
  assert.match(dashboard, /waitForInitialSession\(\)/);
});

test('Auth recovery and Google sign-in restore UI after network failures', () => {
  for (const page of authPages) {
    const html = fs.readFileSync(path.join(root, page), 'utf8');
    assert.match(html, /authRequest\(\(\) => supabaseClient\.auth\.resetPasswordForEmail\(email, \{ redirectTo:/, page);
    assert.match(html, /authRequest\(\(\) => supabaseClient\.auth\.resetPasswordForEmail\(resetEmail, \{ redirectTo:/, page);
    assert.match(html, /authRequest\(\(\) => supabaseClient\.auth\.verifyOtp\(\{\s*email: resetEmail, token: code, type: 'recovery'/, page);
    assert.match(html, /authRequest\(\(\) => supabaseClient\.auth\.updateUser\(\{ password \}\)\)/, page);
    assert.match(html, /authRequest\(\(\) => supabaseClient\.auth\.signInWithOAuth\(/, page);
    assert.doesNotMatch(html, /await supabaseClient\.auth\.(?:resetPasswordForEmail|signInWithOAuth)\(/, page);
  }
});

test('searchable institution dropdowns accept typing on mobile and desktop', () => {
  for (const page of authPages) {
    const html = fs.readFileSync(path.join(root, page), 'utf8');
    assert.ok(html.includes("search.inputMode = 'search';"), page);
    assert.ok(html.includes('if (searchable) search.focus({ preventScroll: true });'), page);
    assert.match(html, /visualViewport\.addEventListener\('resize', \(\) => openDropdowns\.forEach\(d => d\.reposition\(\)\)\)/, page);
    assert.match(html, /visualViewport\.addEventListener\('scroll', \(\) => openDropdowns\.forEach\(d => d\.reposition\(\)\)\)/, page);
  }
});

test('Auth pages retain account verification, recovery, and legal-consent flows', () => {
  for (const page of authPages) {
    const html = fs.readFileSync(path.join(root, page), 'utf8');
    for (const id of ['verifyForm', 'forgotForm', 'resetForm', 'loginForm', 'regForm1', 'regForm2', 'regForm3']) {
      assert.ok(html.includes('id="' + id + '"'), page + ' must retain ' + id);
    }
    assert.match(html, /termsCheck/);
    assert.match(html, /legal\.html#terms/);
    assert.match(html, /legal\.html#privacy/);
  }
});
