import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const reader = await readFile(new URL('../pdf-reader.html', import.meta.url), 'utf8');
const readerCss = await readFile(new URL('../assets/phase4-pdf-reader-inline-1.css', import.meta.url), 'utf8');
const explain = await readFile(new URL('../src/handlers/explain.mjs', import.meta.url), 'utf8');
const tutorChat = await readFile(new URL('../ai-assistant-chat.js', import.meta.url), 'utf8');
const tutorPage = await readFile(new URL('../ai-tutor.html', import.meta.url), 'utf8');

test('PDF reader exposes the four separate document explanation actions', () => {
  for (const label of ['Explain PDF', 'Explain Page', 'Simplify Concept', 'Ask a Question']) {
    assert.ok(reader.includes(label), 'Missing PDF action: ' + label);
  }
  assert.ok(reader.includes('id="exQuestionTools" hidden'), 'Question composer must be hidden until requested');
  assert.ok(!reader.includes('id="exSolveQuestion"'), 'Question solving must not remain inside the PDF assistant');
});

test('PDF explanation layout keeps a desktop split and a mobile reading area', () => {
  assert.match(readerCss, /\.app\.explain-open \.viewer\s*\{[^}]*width:\s*50%/s);
  assert.match(readerCss, /\.app\.explain-open \.explain-sheet\s*\{[^}]*width:\s*50vw/s);
  assert.match(readerCss, /height:min\(50dvh,480px\)/);
  assert.match(readerCss, /overscroll-behavior:contain/);
});

test('PDF question mode is document-grounded and retains bounded follow-up context', () => {
  assert.match(explain, /"question"/);
  assert.match(explain, /question_history/);
  assert.match(explain, /historyBudget = 12000/);
  assert.match(explain, /QUESTION_SYSTEM/);
  assert.match(explain, /PRIME AI Tutor shortcut is optional/);
});

test('worked-question handoff opens the existing PRIME AI Tutor with PDF context', () => {
  assert.match(reader, /prime_pdf_tutor_handoff_v1/);
  assert.match(reader, /ai-tutor\.html\?from=pdf-reader/);
  assert.match(tutorChat, /prime_pdf_tutor_handoff_v1/);
  assert.match(tutorChat, /submit\(contextPrompt, \{ documentContext: true/);
  assert.match(tutorPage, /phase5-shared-client-provider-diagnostics-v1/);
});
