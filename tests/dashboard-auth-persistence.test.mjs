import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const home = readFileSync(new URL('../home.html', import.meta.url), 'utf8');

test('dashboard uses the same Remember me storage choice as every Auth entry point', () => {
  assert.match(home, /const REMEMBER_PREF_KEY = 'prime_auth_remember_v1'/);
  assert.match(home, /localStorage\.getItem\(REMEMBER_PREF_KEY\)/);
  assert.match(home, /const authStorage = \{[\s\S]*?getItem\(key\)[\s\S]*?sessionStorage\.getItem\(key\)[\s\S]*?setItem\(key, value\)[\s\S]*?removeItem\(key\)/);
  assert.match(home, /createClient\(SUPABASE_URL, SUPABASE_KEY, \{ auth: \{ storage: authStorage \} \}\)/);
});

test('dashboard recovery checks the selected session store before showing a reconnect screen', () => {
  assert.match(home, /const authTokenKey = 'sb-ibuqvaqlkpcqqreybiec-auth-token'/);
  assert.match(home, /rememberAuthSession\s*\?\s*\(localStorage\.getItem\(authTokenKey\) \|\| sessionStorage\.getItem\(authTokenKey\)\)\s*:\s*\(sessionStorage\.getItem\(authTokenKey\) \|\| localStorage\.getItem\(authTokenKey\)\)/);
});

test('dashboard hero carousel respects reduced motion and stops while the tab is hidden', () => {
  assert.match(home, /prefers-reduced-motion: reduce/);
  assert.match(home, /function stopHeroCarousel\(\)/);
  assert.match(home, /if\(document\.hidden\)stopHeroCarousel\(\)/);
  assert.match(home, /document\.addEventListener\('visibilitychange'/);
  assert.match(home, /heroMotionPreference\.matches/);
});

test('dashboard hero images load only when their slide becomes active', () => {
  assert.match(home, /image\.dataset\.src=imageUrl/);
  assert.match(home, /const image=el\.querySelector\('img\[data-src\]'\)/);
  assert.match(home, /image\.src=image\.dataset\.src;delete image\.dataset\.src/);
  assert.match(home, /w=1000&q=72/);
  assert.doesNotMatch(home, /w=1600&q=85/);
});
