import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const authPages = ['auth.html', 'login.html', 'signup.html'];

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

test('all Auth entry points implement real Remember me session persistence', () => {
  for (const page of authPages) {
    const html = fs.readFileSync(path.join(root, page), 'utf8');
    assert.match(html, /const REMEMBER_PREF_KEY = 'prime_auth_remember_v1'/, page);
    assert.match(html, /const authStorage = \{[\s\S]*?getItem\(key\)[\s\S]*?setItem\(key, value\)[\s\S]*?removeItem\(key\)/, page);
    assert.match(html, /storage: authStorage/, page);
    assert.match(html, /function setAuthPersistenceFromForm\(\)/, page);
    assert.match(html, /setAuthPersistenceFromForm\(\);\s*const email = form\.email\.value\.trim\(\);/, page);
    assert.match(html, /localStorage\.setItem\(key, value\)/, page);
    assert.match(html, /sessionStorage\.setItem\(key, value\)/, page);
    assert.match(html, /localStorage\.removeItem\(key\)/, page);
    assert.match(html, /sessionStorage\.removeItem\(key\)/, page);
  }
});

test('Auth recovery and Google sign-in restore UI after network failures', () => {
  for (const page of authPages) {
    const html = fs.readFileSync(path.join(root, page), 'utf8');
    assert.match(html, /authRequest\(\(\) => supabaseClient\.auth\.resetPasswordForEmail\(email\)\)/, page);
    assert.match(html, /authRequest\(\(\) => supabaseClient\.auth\.resetPasswordForEmail\(resetEmail\)\)/, page);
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
