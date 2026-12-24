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
