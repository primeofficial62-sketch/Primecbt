import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const homeHtml = readFileSync(new URL('../home.html', import.meta.url), 'utf8');
const homeCss = [
  readFileSync(new URL('../assets/phase4-home-inline-1.css', import.meta.url), 'utf8'),
  readFileSync(new URL('../assets/phase4-home-inline-2.css', import.meta.url), 'utf8'),
  readFileSync(new URL('../assets/phase4-home-inline-3.css', import.meta.url), 'utf8')
].join('\n');
const home = homeHtml + '\n' + homeCss;

test('home profile dropdown keeps the student identity in its own compact row', () => {
  assert.match(home, /id="profileDropdown"/);
  assert.match(home, /class="profile-dropdown-plan-row"><span class="profile-dropdown-identity"/);
  assert.match(home, /\.profile-dropdown-plan-row\{display:flex;flex-direction:column/);
  assert.match(home, /min-width:max-content;max-width:none/);
});

test('home profile dropdown opens and closes from its profile trigger', () => {
  assert.match(home, /id="topAvatar" aria-label="Open profile menu"/);
  assert.match(home, /id="profileDropdown" hidden/);
  assert.match(home, /profileDropdown\.hidden = !open/);
  assert.match(home, /profileTrigger\.addEventListener\('click'/);
});
