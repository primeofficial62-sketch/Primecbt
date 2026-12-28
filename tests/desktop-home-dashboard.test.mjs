import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const home = await readFile(new URL('../home.html', import.meta.url), 'utf8');
const theme = await readFile(new URL('../prime-unified-theme.css', import.meta.url), 'utf8');
const worker = await readFile(new URL('../src/index.mjs', import.meta.url), 'utf8');

test('Quick Actions is a framed dashboard panel with individually framed live links', () => {
  assert.match(home, /section class="quick-actions-section card quick-actions-panel"/);
  assert.equal((home.match(/class="quick-action"/g) || []).length, 5);
  assert.match(home, /href="refer-a-friend\.html"/);
  assert.match(theme, /quick-actions-panel \.quick-action[\s\S]*?border:1px solid #344967!important/);
});

test('Continue Practice and Academic Snapshot share consistent desktop card frames', () => {
  assert.match(home, /id="examPanel"/);
  assert.match(home, /id="learnCard"/);
  assert.match(theme, /#examPanel,[\s\S]*?#learnCard[\s\S]*?border:1px solid #273852!important/);
});

test('Academic Snapshot uses four columns for its four live metrics on desktop', () => {
  assert.match(home, /snapshot-stat snapshot-exam/);
  assert.match(theme, /#examPanel \.snapshot-grid[\s\S]*?grid-template-columns:repeat\(4,minmax\(0,1fr\)\)!important/);
});

test('Home desktop layout uses a constrained responsive two-column dashboard grid', () => {
  assert.match(theme, /#appRoot > \.page > main\.content[\s\S]*?grid-template-columns:repeat\(2,minmax\(0,1fr\)\)!important/);
  assert.match(theme, /max-width:1520px!important/);
  assert.match(theme, /\.pc-challenge-section[\s\S]*?grid-column:1\/-1!important/);
});

test('Cloudflare injects cache-busted global theme and shared navigation styles', () => {
  assert.match(worker, /prime-unified-theme\.css\?v=11/);
  assert.match(worker, /nav\.css\?v=20261224-desktop-nav/);
});
