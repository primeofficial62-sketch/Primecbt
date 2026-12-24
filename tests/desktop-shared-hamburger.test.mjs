import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const nav = await readFile(new URL('../nav.js', import.meta.url), 'utf8');
const home = await readFile(new URL('../home.html', import.meta.url), 'utf8');
const practice = await readFile(new URL('../practice.html', import.meta.url), 'utf8');
const materials = await readFile(new URL('../materials.html', import.meta.url), 'utf8');
const profile = await readFile(new URL('../profile.html', import.meta.url), 'utf8');

test('bottom-only student pages retain mobile tabs and always build the shared drawer', () => {
  assert.match(nav, /b\\.dataset\\.nav === 'bottom-only' && !window\\.matchMedia/);
  assert.match(nav, /const drawer = \`/);
  assert.match(nav, /const burger = document\\.createElement\\('button'\\)/);
  assert.doesNotMatch(nav, /if \\(b\\.dataset\\.nav === 'bottom-only' && hasLegacyDesktopMenu\\) return/);
});

test('Home retires its legacy sidebar and uses the same shared desktop hamburger', () => {
  assert.match(home, /id="desktopMenuToggle"/);
  assert.match(home, /id="siteMenu"/);
  assert.match(nav, /legacyToggle\\.hidden = true/);
  assert.match(nav, /legacyMenu\\.hidden = true/);
  assert.match(nav, /const burger = document\\.createElement\\('button'\\)/);
});

test('Practice, Materials and Profile load the updated shared desktop drawer script', () => {
  for (const page of [practice, materials, profile]) {
    assert.match(page, /nav\\.js\\?v=20261224-phase1-shared-drawer-1/);
    assert.match(page, /data-nav="bottom-only"/);
  }
});
