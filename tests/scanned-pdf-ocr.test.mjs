import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const admin = await readFile(new URL('../api/admin.js', import.meta.url), 'utf8');

test('scanned PDF OCR uses smaller bounded page batches', () => {
  assert.match(admin, /const OCR_PAGES = 6;/);
  assert.match(admin, /const OCR_MAX_BYTES = 8 \* 1024 \* 1024;/);
});

test('Gemini vision requests rotate across a wider key pool', () => {
  assert.match(admin, /const keyAttemptLimit = hasInlineData \? Math\.min\(usable\.length, 16\) : Math\.min\(usable\.length, fastQuestionBatch \? 1 : 3\)/);
  assert.match(admin, /for \(const k of rotated\.slice\(0, keyAttemptLimit\)\)/);
  assert.match(admin, /const hasInlineData = \(body\.contents \|\| \[\]\)\.some/);
});

test('vision quota and transient failures try the next Gemini model', () => {
  assert.match(admin, /if \(res\.status === 429\)[\s\S]{0,320}continue;/);
  assert.match(admin, /if \(res\.status === 503\)[\s\S]{0,320}continue;/);
  assert.match(admin, /if \(!hasInlineData && timeLeft\(\) > 10000\)/);
});

test('blank or unusable vision responses fail with an actionable OCR error', () => {
  assert.match(admin, /const readable = transcript\.replace/);
  assert.match(admin, /Gemini vision returned no usable OCR text/);
});

test('oversized single scanned pages are reported instead of silently skipped', () => {
  assert.match(admin, /A scanned PDF page is too large for OCR/);
});

test('Gemini 4 Hydrogen is an OCR-only fallback after the configured Gemini models', () => {
  assert.match(admin, /const modelCandidates = hasInlineData \? geminiModels\(\)\.concat\(\['gemini-4-hydrogen'\]\) : \(fastQuestionBatch \? geminiModels\(\)\.slice\(0, 3\) : geminiModels\(\)\)/);
  assert.match(admin, /for \(const model of Array\.from\(new Set\(modelCandidates\)\)\)/);
});
