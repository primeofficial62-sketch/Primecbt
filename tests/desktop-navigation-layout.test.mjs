import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const theme = await readFile(new URL('../prime-unified-theme.css', import.meta.url), 'utf8');
const nav = await readFile(new URL('../nav.css', import.meta.url), 'utf8');
const home = await readFile(new URL('../home.html', import.meta.url), 'utf8');

test('desktop hides the shared bottom navigation even on legacy bottom-only pages', () => {
  assert.ok(theme.includes('html body nav.pn-bottom'));
  assert.ok(nav.includes('html body[data-nav="bottom-only"].pn-has-bottom nav.pn-bottom'));
  assert.ok(nav.lastIndexOf('display:none!important') > nav.lastIndexOf('display:grid!important'));
  assert.ok(home.includes('data-nav="bottom-only"'));
});

test('desktop retains the hamburger navigation triggers', () => {
  assert.ok(theme.includes('html body .pn-burger,\n  html body .desktop-menu-toggle'));
  assert.ok(theme.includes('display:flex!important'));
  assert.ok(nav.includes('.pn-drawer.is-open'));
});

test('desktop removes mobile-only bottom padding reserved for the fixed nav', () => {
  assert.ok(nav.includes('html body.pn-has-bottom main,\n  html body.pn-has-bottom .content'));
  assert.ok(nav.includes('padding-bottom:clamp(24px,3vw,48px)!important'));
});
