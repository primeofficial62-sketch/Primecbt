import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const admin = await readFile(new URL('../api/admin.js', import.meta.url), 'utf8');

test('scanned PDF OCR uses smaller bounded page batches', () => {
  assert.match(admin, /const OCR_PAGES = 6;/);
  assert.match(admin, /const OCR_MAX_BYTES = 8 \* 1024 \* 1024;/);
});

test('Gemini vision requests rotate across a wider key pool', () => {
  assert.match(admin, /rotated\.slice\(0, hasInlineData \? 8 : 3\)/);
  assert.match(admin, /const hasInlineData = \(body\.contents \|\| \[\]\)\.some/);
});

test('vision quota and transient failures try the next Gemini model', () => {
  assert.match(admin, /if \(res\.status === 429\)[\s\S]{0,320}if \(hasInlineData\) continue;/);
  assert.match(admin, /if \(res\.status === 503\)[\s\S]{0,320}if \(hasInlineData\) continue;/);
  assert.match(admin, /if \(!hasInlineData && timeLeft\(\) > 10000\)/);
});

test('oversized single scanned pages are reported instead of silently skipped', () => {
  assert.match(admin, /A scanned PDF page is too large for OCR/);
});
