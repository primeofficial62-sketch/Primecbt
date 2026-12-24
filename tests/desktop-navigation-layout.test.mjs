import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const theme = await readFile(new URL('../prime-unified-theme.css', import.meta.url), 'utf8');
const nav = await readFile(new URL('../nav.css', import.meta.url), 'utf8');
const home = await readFile(new URL('../home.html', import.meta.url), 'utf8');

test('desktop hides the shared bottom navigation even on legacy bottom-only pages', () => {
  assert.match(theme, /@media\\s*\\(min-width:\\s*1024px\\)[\\s\\S]*?nav\\.pn-bottom[\\s\\S]*?display:none!important/);
  assert.match(nav, /@media \\(min-width:1024px\\)[\\s\\S]*?data-nav=\"bottom-only\"[\\s\\S]*?display:none!important/);
  assert.match(home, /data-nav=\"bottom-only\"/);
});

test('desktop retains the hamburger navigation triggers', () => {
  assert.match(theme, /\\.pn-burger[\\s\\S]*?display:flex!important/);
  assert.match(theme, /\\.desktop-menu-toggle[\\s\\S]*?display:flex!important/);
  assert.match(nav, /\\.pn-drawer\\.is-open/);
});

test('desktop removes mobile-only bottom padding reserved for the fixed nav', () => {
  assert.match(nav, /\\.pn-has-bottom main,[\\s\\S]*?\\.pn-has-bottom \\.content[\\s\\S]*?padding-bottom:clamp\\(24px,3vw,48px\\)!important/);
});
