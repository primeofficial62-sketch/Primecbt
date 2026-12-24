import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const nav = await readFile(new URL('../nav.js', import.meta.url), 'utf8');
const home = await readFile(new URL('../home.html', import.meta.url), 'utf8');
const practice = await readFile(new URL('../practice.html', import.meta.url), 'utf8');
const materials = await readFile(new URL('../materials.html', import.meta.url), 'utf8');
const profile = await readFile(new URL('../profile.html', import.meta.url), 'utf8');

test('bottom-only student pages retain mobile tabs but create the shared desktop drawer', () => {
  assert.match(nav, /b\.dataset\.nav === 'bottom-only' && !window\.matchMedia\('\(min-width:1024px\)'\)\.matches/);
  assert.match(nav, /const drawer = \(b\.dataset\.nav === 'bottom-only' && hasLegacyDesktopMenu\) \? '' :/);
  assert.match(nav, /const burger = document\.createElement\('button'\)/);
});

test('Home keeps its existing single custom desktop hamburger instead of duplicating it', () => {
  assert.match(home, /id="desktopMenuToggle"/);
  assert.match(home, /id="siteMenu"/);
  assert.match(nav, /if \(b\.dataset\.nav === 'bottom-only' && hasLegacyDesktopMenu\) return/);
});

test('Practice, Materials and Profile load the updated shared desktop drawer script', () => {
  for (const page of [practice, materials, profile]) {
    assert.match(page, /nav\.js\?v=20261224-phase1-shared-drawer-1/);
    assert.match(page, /data-nav="bottom-only"/);
  }
});
