import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { Script } from 'node:vm';

test('My Courses inline JavaScript parses without escaped line-break tokens', async () => {
  const html = await readFile(new URL('../my-courses.html', import.meta.url), 'utf8');
  const scripts = [...html.matchAll(/<script\\b(?![^>]*\\bsrc=)[^>]*>([\\s\\S]*?)<\\/script>/gi)]
    .map(match => match[1])
    .filter(source => source.trim());
  assert.ok(scripts.length > 0, 'expected at least one inline script');
  for (const [index, source] of scripts.entries()) {
    assert.doesNotMatch(source, /\\\\nasync function/, 'inline function boundaries must use real newlines');
    assert.doesNotMatch(source, /\\\\n\\$\(/, 'event listeners must not be separated by literal backslash-n');
    assert.doesNotThrow(() => new Script(source, { filename: 'my-courses.html inline script ' + (index + 1) }));
  }
});
