import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';

test('CBT supports JAMB keyboard navigation and two-step submission controls', async () => {
  const cbt = await readFile(new URL('../cbt.html', import.meta.url), 'utf8');
  assert.match(cbt, /k === 'P' \|\| e\.key === 'ArrowLeft'/);
  assert.match(cbt, /k === 'N' \|\| e\.key === 'ArrowRight'/);
  assert.match(cbt, /k === 'S'\) \{ e\.preventDefault\(\); openSubmit\(\); \}/);
  assert.match(cbt, /if \(k === 'Y'\) \{ e\.preventDefault\(\); submit\(false\); \}/);
  assert.match(cbt, /else if \(k === 'R'\) \{ e\.preventDefault\(\); S\.retry = null; el\.dlg\.close\(\); \}/);

  const scripts = [];
  let cursor = 0;
  while ((cursor = cbt.indexOf('<script', cursor)) >= 0) {
    const open = cbt.indexOf('>', cursor);
    const close = cbt.indexOf('</script>', open);
    if (open < 0 || close < 0) break;
    const source = cbt.slice(open + 1, close);
    if (source.trim()) scripts.push(source);
    cursor = close + 9;
  }
  assert.ok(scripts.length);
  new vm.Script(scripts.at(-1));
});
