import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const html = await readFile(new URL('../admin/admin.html', import.meta.url), 'utf8');

test('all admin buttons and navigation controls use solid deep navy', () => {
  assert.match(html, /html body button,[\s\S]*?background-color: #070D1C !important/);
  assert.match(html, /html body \.nav,[\s\S]*?background-color: #070D1C !important/);
  assert.match(html, /html body \.nav\.active,[\s\S]*?background-color: #070D1C !important/);
  assert.match(html, /html body \.subadmin-nav-card\.active,[\s\S]*?background-color: #070D1C !important/);
  assert.match(html, /html body button:disabled\s*\{[\s\S]*?background-color: #070D1C !important/);
  assert.doesNotMatch(html, /background-color:#06142E!important;color:#62F5D0/);
});

test('button hover state remains navy and readable', () => {
  assert.match(html, /html body button:hover,[\s\S]*?background-color: #10192B !important/);
});
