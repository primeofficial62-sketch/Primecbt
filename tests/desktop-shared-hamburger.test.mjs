import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const nav = await readFile(new URL('../nav.js', import.meta.url), 'utf8');
const home = await readFile(new URL('../home.html', import.meta.url), 'utf8');
const practice = await readFile(new URL('../practice.html', import.meta.url), 'utf8');
const materials = await readFile(new URL('../materials.html', import.meta.url), 'utf8');
const profile = await readFile(new URL('../profile.html', import.meta.url), 'utf8');

test('bottom-only student pages retain mobile tabs and always build the shared drawer', () => {
  assert.ok(nav.includes("b.dataset.nav === 'bottom-only' && !window.matchMedia"));
  assert.ok(nav.includes('const drawer = `'));
  assert.ok(nav.includes("const burger = document.createElement('button')"));
  assert.ok(!nav.includes("if (b.dataset.nav === 'bottom-only' && hasLegacyDesktopMenu) return"));
});

test('Home retires its legacy sidebar and uses the same shared desktop hamburger', () => {
  assert.ok(home.includes('id="desktopMenuToggle"'));
  assert.ok(home.includes('id="siteMenu"'));
  assert.ok(nav.includes('legacyToggle.hidden = true'));
  assert.ok(nav.includes('legacyMenu.hidden = true'));
  assert.ok(nav.includes("const burger = document.createElement('button')"));
});

test('Practice and Materials retain bottom-only mobile tabs while Profile uses the standard desktop hamburger', () => {
  for (const page of [practice, materials]) {
    assert.ok(page.includes('nav.js?v=20270101-navigation-auth-fix-v3'));
    assert.ok(page.includes('data-nav="bottom-only"'));
  }
  assert.ok(profile.includes('nav.js?v=20270101-navigation-auth-fix-v3'));
  assert.ok(!profile.includes('data-nav="bottom-only"'));
});


test('desktop hamburger is fixed independently of each page header and Learn is the mobile label', () => {
  assert.ok(nav.includes("['materials.html', 'Materials', I.materials]"));
  assert.ok(nav.includes("['materials.html', 'Materials']"));
  assert.ok(nav.includes("burger.className = 'pn-burger pn-burger--float'"));
});
