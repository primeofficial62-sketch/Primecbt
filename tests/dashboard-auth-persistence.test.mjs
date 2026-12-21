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
