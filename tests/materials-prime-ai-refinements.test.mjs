import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const learn = await readFile(new URL('../learn.js', import.meta.url), 'utf8');
const materials = await readFile(new URL('../materials.html', import.meta.url), 'utf8');
const studyTools = await readFile(new URL('../src/handlers/study-tools.mjs', import.meta.url), 'utf8');
const standard = await readFile(new URL('../src/lib/prime-ai-standard.mjs', import.meta.url), 'utf8');
const styles = await readFile(new URL('../assets/phase4-materials-inline-1.css', import.meta.url), 'utf8');

test('Materials lesson controls are compact and Ask PRIME has no answer playback control', () => {
  assert.match(styles, /min-height:34px/);
  assert.doesNotMatch(materials, /learnSpeakAnswer/);
  assert.doesNotMatch(learn, /learnSpeakAnswer/);
});

test('Ask PRIME renders each student question and AI answer as separate conversation entries', () => {
  assert.match(learn, /const question=document\.createElement\('div'\)/);
  assert.match(learn, /const answer=document\.createElement\('section'\)/);
  assert.doesNotMatch(learn, /id="learnPending"/);
});

test('Materials normalizes unwrapped formula lines into display math and preserves fenced code', () => {
  assert.match(learn, /function normalizeMathSource\(value\)/);
  assert.match(learn, /return rawLatex\|\|equation\?'\$\$'/);
  assert.match(learn, /if\(inFence\)return line/);
});

test('Lesson flashcards use a bounded fast provider path and a retry control', () => {
  assert.match(studyTools, /async function generateFastStudyJson/);
  assert.match(studyTools, /timeoutMs: 22000/);
  assert.match(studyTools, /keys\.slice\(0, 2\)/);
  assert.match(studyTools, /env\.OPENAI_API_KEY/);
  assert.match(studyTools, /generateFastStudyJson\(env, url, SYSTEM, lessonText, prompt\)/);
  assert.match(learn, /retry\.textContent='Try again'/);
});

test('The shared PRIME AI intelligence standard is applied across all major AI handlers', async () => {
  assert.match(standard, /PRIME AI INTELLIGENCE STANDARD/);
  for (const path of ['../api/assistant.js','../src/handlers/study-tools.mjs','../src/handlers/explain.mjs','../src/handlers/ai-intelligence.mjs','../src/handlers/learning-intelligence.mjs']) {
    const source = await readFile(new URL(path, import.meta.url), 'utf8');
    assert.match(source, /PRIME_AI_INTELLIGENCE_STANDARD/);
  }
});


test('Lesson summaries require exact mathematical fidelity and render formula-bearing revision lists', () => {
  assert.match(studyTools, /MATHEMATICS PRESERVATION IS MANDATORY/);
  assert.match(studyTools, /Key formulas and mathematical relationships/);
  assert.match(learn, /li\.innerHTML=markdown\(String\(item\)\);renderMath\(li\)/);
});

test('Ask PRIME composer starts compact and grows only as the student types', () => {
  assert.match(materials, /id="learnQuestion" rows="1"/);
  assert.match(learn, /function resizeLearnQuestion\(\)/);
  assert.match(learn, /Math\.min\(180,Math\.max\(48,learnQuestionInput\.scrollHeight\)\)/);
  assert.match(styles, /#learnQuestion\{height:48px;min-height:48px;max-height:180px;resize:none/);
});
