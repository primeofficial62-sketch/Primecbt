import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const [adminHtml, adminApi] = await Promise.all([
  readFile(new URL('../admin/admin.html', import.meta.url), 'utf8'),
  readFile(new URL('../api/admin.js', import.meta.url), 'utf8')
]);

test('Practice and Materials queue displays PDF question-bank status and per-material progress', () => {
  assert.match(adminHtml, /PDF practice banks/);
  assert.match(adminHtml, /PDF reader practice bank/);
  assert.match(adminHtml, /pdf_bank_summary/);
  assert.match(adminHtml, /pdf_questions/);
  assert.match(adminHtml, /pdf_bank_error/);
  assert.match(adminHtml, /PDF practice banks retried/);
  assert.match(adminHtml, /Process one practice bank now/);
  assert.match(adminApi, /async process_pdf_question_banks_now\(/);
  assert.match(adminApi, /background\(processPdfQuestionBankJobs\(1\)\)/);
  assert.match(adminApi, /process_pdf_question_banks_now:'questions_generate'/);
});

test('sub-admins with question-generation permission can preview and queue PDF practice banks', () => {
  assert.match(adminApi, /pdf_question_bank_preview:'questions_generate'/);
  assert.match(adminApi, /pdf_question_bank_start_course:'questions_generate'/);
  assert.match(adminApi, /'pdf_question_bank_start_course'/);
});

test('PDF bank generation remains automatic and course-scoped in the admin UI', () => {
  assert.match(adminHtml, /pdf_question_bank_preview/);
  assert.match(adminHtml, /pdf_question_bank_start_course/);
  assert.match(adminHtml, /Generate 100 questions per PDF/);
});
