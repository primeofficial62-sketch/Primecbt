import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const learn = await readFile(new URL('../learn.js', import.meta.url), 'utf8');
const materials = await readFile(new URL('../materials.html', import.meta.url), 'utf8');

test('PRIME Learn keeps AI flashcards hidden until premium entitlement checks are available through D1', () => {
  assert.match(materials, /id="learnFlashcardToolPanel" hidden/);
  assert.match(learn, /\$\('learnFlashcardToolPanel'\)\.hidden=true/);
  assert.doesNotMatch(learn, /db\.rpc\(/);
});

test('AI flashcards remain lesson-grounded and support reveal interaction when enabled', () => {
  assert.match(learn, /action:'learn_flashcards'/);
  assert.match(learn, /lesson_text:lessonText\.slice\(0,16000\)/);
  assert.match(learn, /aria-pressed/);
  assert.match(learn, /item\.back/);
});
