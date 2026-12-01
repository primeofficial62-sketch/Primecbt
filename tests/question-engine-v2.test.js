'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { validateCandidate, validateBatch, normalizeQuestionText } = require('../api/question-engine-v2.js');

function validPdf(overrides = {}) {
  return {
    question: 'A sample university-level question that requires careful reasoning?',
    options: ['First plausible answer', 'Second plausible answer', 'Third plausible answer', 'Fourth plausible answer'],
    correct_index: 2,
    explanation: 'The correct answer follows from applying the stated principle step by step.',
    difficulty: 'difficult',
    source_type: 'PDF_GROUNDED',
    source_material_id: 'material-uuid',
    source_pages: [3, 4],
    source_quote: 'The source passage supporting the assessed concept.',
    ...overrides
  };
}

test('accepts a structurally valid PDF-grounded question', () => {
  const result = validateCandidate(validPdf());
  assert.equal(result.valid, true);
  assert.equal(result.normalized.correct_index, 2);
  assert.deepEqual(result.normalized.source_pages, [3, 4]);
});

test('rejects missing options, invalid answer index and weak explanation', () => {
  const result = validateCandidate(validPdf({
    options: ['Only one'],
    correct_index: 4,
    explanation: 'Too short'
  }));
  assert.equal(result.valid, false);
  assert.ok(result.errors.length >= 3);
});

test('rejects PDF-grounded questions without page-level evidence', () => {
  const result = validateCandidate(validPdf({ source_pages: [], source_quote: '' }));
  assert.equal(result.valid, false);
  assert.ok(result.errors.some(x => x.includes('source_pages')));
  assert.ok(result.errors.some(x => x.includes('source_quote')));
});

test('rejects non-numeric answer indexes instead of coercing them to option zero', () => {
  const result = validateCandidate(validPdf({ correct_index: null }));
  assert.equal(result.valid, false);
  assert.ok(result.errors.some(x => x.includes('correct_index')));
});

test('rejects duplicate source page references', () => {
  const result = validateCandidate(validPdf({ source_pages: [3, 3] }));
  assert.equal(result.valid, false);
  assert.ok(result.errors.some(x => x.includes('source_pages')));
});

test('requires explicit human approval for supplemental knowledge', () => {
  const candidate = validPdf({
    source_type: 'SUPPLEMENTAL_KNOWLEDGE',
    human_approval_required: false
  });
  const result = validateCandidate(candidate);
  assert.equal(result.valid, false);
  assert.ok(result.errors.some(x => x.includes('human academic approval')));
});

test('normalizes superficial punctuation and case differences', () => {
  assert.equal(
    normalizeQuestionText('What is  THE  concept?'),
    normalizeQuestionText('what is the concept')
  );
});

test('rejects exact normalized duplicates within a batch and against existing items', () => {
  const first = validPdf();
  const second = validPdf({ question: 'A sample university-level question that requires careful reasoning!' });
  const result = validateBatch([first, second], []);
  assert.equal(result.accepted.length, 1);
  assert.equal(result.rejected.length, 1);
  const existing = validateBatch([first], [normalizeQuestionText(first.question)]);
  assert.equal(existing.accepted.length, 0);
  assert.equal(existing.rejected.length, 1);
});
