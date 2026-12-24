import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';

const adminHtml = await readFile(new URL('../admin/admin.html', import.meta.url), 'utf8');
const adminApi = await readFile(new URL('../api/admin.js', import.meta.url), 'utf8');

test('Phase 6 question generator presents a guided workflow without replacing generation modes', () => {
  assert.match(adminHtml, /Question Generator/);
  assert.match(adminHtml, /Build a reliable question bank/);
  assert.match(adminHtml, /gqModeChoice/);
  assert.match(adminHtml, /Course question bank/);
  assert.match(adminHtml, /PDF question banks/);
  assert.match(adminHtml, /id="gqMode"/);
  assert.match(adminHtml, /id="gqCourse"/);
  assert.match(adminHtml, /id="gqQuantity"/);
  assert.match(adminHtml, /id="gqStart"/);
});

test('Phase 6 topic selector supports search, select-all and an accurate selected-topic count', () => {
  assert.match(adminHtml, /id="gqTopicSearch"/);
  assert.match(adminHtml, /id="gqTopicCount"/);
  assert.match(adminHtml, /function syncTopicSelection\(\)/);
  assert.match(adminHtml, /card\.getAttribute\('data-topic-search'\)/);
  assert.match(adminHtml, /selected \+ ' of ' \+ boxes\.length \+ ' topics selected'/);
});

test('Phase 6 preserves bounded generation, source selection, duplicate checks and PDF queueing', () => {
  assert.match(adminHtml, /var GQ_BATCH = 50/);
  assert.match(adminHtml, /api\('generation_sources'/);
  assert.match(adminHtml, /runGenerateQuestions\(course, quantity, chosen/);
  assert.match(adminHtml, /pdf_question_bank_start_course/);
  assert.match(adminHtml, /runGenerateAllCourses\(list, quantity/);
  assert.match(adminApi, /async generate_course_questions\(req, res, b\)/);
  assert.match(adminApi, /async generation_sources\(req, res, b\)/);
  assert.match(adminApi, /duplicate/i);
  assert.match(adminApi, /totalTarget/);
});

test('Phase 6 inline admin scripts remain syntactically valid', () => {
  const scripts = [...adminHtml.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)];
  for (let i = 0; i < scripts.length; i++) {
    if (/\bsrc\s*=/.test(scripts[i][1])) continue;
    new vm.Script(scripts[i][2], { filename: 'phase6-admin-inline-' + i + '.js' });
  }
});
