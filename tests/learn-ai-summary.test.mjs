import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const learn = await readFile(new URL('../learn.js', import.meta.url), 'utf8');
const materials = await readFile(new URL('../materials.html', import.meta.url), 'utf8');

test('PRIME Learn keeps AI summaries hidden until premium entitlement checks are available through D1', () => {
  assert.match(materials, /id="learnSummaryToolPanel" hidden/);
  assert.match(learn, /\$\('learnSummaryToolPanel'\)\.hidden=true/);
  assert.doesNotMatch(learn, /db\.rpc\(/);
});

test('AI summary requests remain lesson-grounded and use the dedicated server action', () => {
  assert.match(learn, /action:'learn_summary'/);
  assert.match(learn, /lesson_text:lessonText\.slice\(0,16000\)/);
  assert.match(learn, /key_points/);
  assert.match(learn, /likely_questions/);
});
