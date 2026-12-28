import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

test('Answer Review opens on incorrect answers only', async () => {
  const review = await readFile(new URL('../answer-review.html', import.meta.url), 'utf8');
  const results = await readFile(new URL('../results.html', import.meta.url), 'utf8');

  assert.match(review, /filter:\s*'wrong',\s*currentId:\s*null/);
  assert.match(review, /const matches = \(x, f\) => f === 'all' \|\| \(f === 'flagged' \? x\.flagged : x\.status === f\)/);
  assert.match(results, /if \(!section\.hidden\) \{ reviewFilter = 'wrong'; renderReview\(\); \}/);
  assert.match(results, /if \(reviewFilter === 'wrong'\) return x\.answered && !x\.isCorrect/);
});
