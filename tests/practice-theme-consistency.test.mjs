import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const pages = await Promise.all(['practice.html', 'practice-setup.html', 'cbt.html'].map(async path => {
  const html = await readFile(new URL('../' + path, import.meta.url), 'utf8');
  if (path !== 'practice.html') return html;
  const css = await readFile(new URL('../assets/phase4-practice-inline-1.css', import.meta.url), 'utf8');
  return html + '\\n' + css;
}));

test('Practice landing, setup and CBT use the approved PRIME navy and mint palette', () => {
  for (const page of pages) {
    assert.match(page, /#070D1C/i, 'deep navy background token is required');
    assert.match(page, /#10192B/i, 'dark blue surface token is required');
    assert.match(page, /#31D3A2/i, 'mint accent token is required');
    for (const legacy of ['#060b1a', '#050B1A', '#0B1530', '#0f172a', '#10b981', '#34d399', '#2dd4bf', '#00E5B0']) {
      assert.equal(page.toLowerCase().includes(legacy.toLowerCase()), false, 'legacy theme token remains: ' + legacy);
    }
  }
});
