import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const read = (path) => readFile(new URL('../' + path, import.meta.url), 'utf8');

test('pathway selector presents two distinct account pathways', async () => {
  const html = await read('pathway.html');
  assert.match(html, /University Learning/);
  assert.match(html, /External Examinations/);
  assert.match(html, /cannot switch an account/i);
  assert.match(html, /\/signup\.html\?pathway=university/);
  assert.match(html, /\/external-auth\.html\?pathway=external/);
});

test('public get-started actions require pathway selection first', async () => {
  const html = await read('get-started.html');
  assert.match(html, /href="\/pathway\.html\?mode=signup"/);
  assert.match(html, /href="\/pathway\.html\?mode=login"/);
});

test('external auth is isolated and does not enable unsafe Google OAuth yet', async () => {
  const html = await read('external-auth.html');
  assert.match(html, /prime_experience:'external_exams'/);
  assert.match(html, /pathway:'exam_preparation'/);
  assert.match(html, /Continue with Google · secure setup pending/);
  assert.match(html, /disabled aria-disabled="true"/);
  assert.match(html, /University Learning/);
  assert.match(html, /external_exam_profiles/);
  assert.match(html, /external-home\.html/);
});

test('external home verifies pathway and profile before loading external content', async () => {
  const html = await read('external-home.html');
  assert.match(html, /prime_experience!=='external_exams'/);
  assert.match(html, /external_exam_profiles/);
  assert.match(html, /external_exam_subjects/);
  assert.match(html, /external_exam_updates/);
  assert.match(html, /auth\.signOut/);
});
