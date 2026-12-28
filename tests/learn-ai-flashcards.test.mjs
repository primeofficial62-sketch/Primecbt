import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const learn = await readFile(new URL('../learn.js', import.meta.url), 'utf8');
const materials = await readFile(new URL('../materials.html', import.meta.url), 'utf8');

test('PRIME Learn shows AI flashcards only when the Premium entitlement is enabled', () => {
  assert.match(materials, /id="learnFlashcardToolPanel" hidden/);
  assert.match(learn, /p_feature_key:'learn_ai_flashcards'/);
  assert.match(learn, /flashcardAccess\.data===true\)\$\('learnFlashcardToolPanel'\)\.hidden=false/);
});

test('AI flashcards are generated from the selected lesson and support reveal interaction', () => {
  assert.match(learn, /action:'learn_flashcards'/);
  assert.match(learn, /lesson_text:lessonText\.slice\(0,16000\)/);
  assert.match(learn, /aria-pressed/);
  assert.match(learn, /item\.back/);
});
