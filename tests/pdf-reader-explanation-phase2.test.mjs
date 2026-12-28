import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const reader = await readFile(new URL('../pdf-reader.html', import.meta.url), 'utf8');
const readerCss = await readFile(new URL('../assets/phase4-pdf-reader-inline-1.css', import.meta.url), 'utf8');
const explain = await readFile(new URL('../src/handlers/explain.mjs', import.meta.url), 'utf8');
const tutorChat = await readFile(new URL('../ai-assistant-chat.js', import.meta.url), 'utf8');
const tutorPage = await readFile(new URL('../ai-tutor.html', import.meta.url), 'utf8');

test('PDF reader exposes the four separate document explanation actions', () => {
  for (const label of ['Explain entire PDF', 'Explain this page', 'Simplify concept', 'Ask a question']) {
    assert.ok(reader.includes(label), 'Missing PDF action: ' + label);
  }
  assert.ok(reader.includes('id="exQuestionTools" hidden'), 'Question composer must be hidden until requested');
  assert.ok(!reader.includes('id="exSolveQuestion"'), 'Question solving must not remain inside the PDF assistant');
});

test('PDF explanation opens as a full-screen reading view with collapsible options', () => {
  assert.match(reader, /id="exPracticeBtn"/);
  assert.match(reader, /id="exOptionsToggle"[^>]*aria-expanded="false"/);
  assert.match(reader, /id="explanationOptions"[^>]*hidden/);
  assert.match(reader, /Explore Explanation Options/);
  assert.match(readerCss, /\.app\.explain-open \.viewer[^}]*visibility:visible/s);
  assert.match(readerCss, /\.app\.explain-open \.explain-sheet:not\(\.explain-chat-mode\)[^{]*\{[^}]*height:min\(72dvh/s);
  assert.match(readerCss, /#explanationOptions\.explain-actions\.is-expanded[^}]*max-height:min\(42dvh/s);
  assert.match(reader, /classList\.toggle\('is-expanded', opening\)/);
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


test('Practice with this PDF switches out of the AI explanation and chat modes', () => {
  assert.match(reader, /function openPdfPractice\(\)\s*\{[\s\S]*?if \(!\$\('explainSheet'\)\.hidden \|\| explainChatOpen\) closeExplain\(\);[\s\S]*?\$\('pdfPracticeOverlay'\)\.hidden = false/);
  assert.match(reader, /\$\('exPracticeBtn'\)\.addEventListener\('click', openPdfPractice\)/);
  assert.match(reader, /\$\('pdfPracticeFab'\)\.addEventListener\('click', openPdfPractice\)/);
  assert.match(readerCss, /\.pdf-practice-overlay\{position:fixed;inset:0;z-index:1300;/);
});


test('PDF practice setup view is selected case-insensitively so the overlay is never blank', () => {\n  assert.match(reader, /function pdfPracticeShow\\(view\\)\\s*\\{const activeView=String\\(view\\|\\|'setup'\\)\\.toLowerCase\\(\\)/);\n  assert.match(reader, /pdfPracticeShow\\('Setup'\\)/);\n});\n\ntest('PDF explainer stays over the visible PDF and explanation options start genuinely collapsed', () => {
  assert.match(readerCss, /\.app\.explain-open \.viewer\s*\{[^}]*display:\s*flex\s*!important[^}]*visibility:\s*visible\s*!important/s);
  assert.match(readerCss, /#explanationOptions\.explain-actions\[hidden\]\s*\{\s*display:\s*none\s*!important/s);
  assert.match(readerCss, /#explanationOptions\.explain-actions\.is-expanded\s*\{[^}]*max-height:\s*min\(42dvh,\s*360px\)/s);
  assert.match(reader, /id="explanationOptions"[^>]*hidden/);
  assert.match(reader, /panel\.classList\.toggle\('is-expanded', opening\)/);
});
