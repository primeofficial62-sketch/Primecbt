import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const nav = await readFile(new URL('../nav.js', import.meta.url), 'utf8');

test('shared navigation drawer closes with Escape and restores focus to its trigger', () => {
  assert.match(nav, /if \(e\.key === 'Escape'\)[\s\S]*?setDrawer\(false\)/);
  assert.match(nav, /else burger\.focus\(\)/);
});

test('shared navigation traps keyboard focus while the desktop drawer is open', () => {
  const handler = nav.match(/document\.addEventListener\('keydown',[\s\S]*?\n  \}\);/);
  assert.ok(handler, 'shared navigation must register its keyboard handler');
  assert.match(handler[0], /drawerEl\.classList\.contains\('is-open'\)/);
  assert.match(handler[0], /e\.key !== 'Tab'/);
  assert.match(handler[0], /e\.shiftKey/);
  assert.match(handler[0], /drawerEl\.contains\(document\.activeElement\)/);
  assert.match(handler[0], /last\.focus\(\)/);
  assert.match(handler[0], /first\.focus\(\)/);
  assert.match(handler[0], /e\.preventDefault\(\)/);
});

test('navigation drawer focus trap ignores hidden and disabled controls', () => {
  assert.match(nav, /button:not\(\[disabled\]\)/);
  assert.match(nav, /!element\.hidden/);
  assert.match(nav, /aria-hidden/);
});


test('shared mobile navigation consolidates legacy bars and never opens a second tab', () => {
  assert.match(nav, /nav\\.pn-bottom, nav\\.bottom-nav, nav\\.mobile-bottom-nav, nav\\.mobile-nav/);
  assert.match(nav, /existingBars\\.forEach\\(\\(bar\\) => bar\\.remove\\(\\)\\)/);
  assert.match(nav, /target="_self"/);
  assert.match(nav, /\\['materials\\.html', 'Materials'/);
});

test('shared navigation uses only the current PRIME Auth client and never the retired project', () => {
  assert.doesNotMatch(nav, /ibuqvaqlkpcqqreybiec/);
  assert.match(nav, /window\\.PrimeAuth && window\\.PrimeAuth\\.client/);
  assert.match(nav, /client\\.auth\\.signOut\\(\\{ scope: 'local' \\}\\)/);
  assert.match(nav, /waitForInitialSession\\(\\)/);
});

test('Home, Profile and Community share the current PRIME Auth session before navigation actions', async () => {
  const read = async (name) => await (await import('node:fs/promises')).readFile(new URL('../' + name, import.meta.url), 'utf8');
  const [home, profile, community] = await Promise.all(['home.html', 'profile.html', 'community.html'].map(read));
  assert.doesNotMatch(home + profile, /ibuqvaqlkpcqqreybiec/);
  assert.match(home, /window\\.PrimeAuth\\.client/);
  assert.match(profile, /prime-auth\\.js\\?v=20270101-navigation-auth-fix-v1/);
  assert.match(profile, /window\\.PrimeAuth\\.waitForInitialSession\\(\\)/);
  assert.match(profile, /sb = window\\.PrimeAuth\\.client/);
  assert.match(community, /prime-auth\\.js\\?v=20270101-navigation-auth-fix-v1[\\s\\S]*?nav\\.js\\?v=20270101-navigation-auth-fix-v2/);
});

test('the five primary sections load the same cache-busted navigation asset', async () => {
  const fs = await import('node:fs/promises');
  for (const page of ['home.html', 'practice.html', 'materials.html', 'community.html', 'profile.html']) {
    const html = await fs.readFile(new URL('../' + page, import.meta.url), 'utf8');
    assert.match(html, /nav\\.js\\?v=20270101-navigation-auth-fix-v2/, page);
  }
});
