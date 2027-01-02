import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const root = new URL('../', import.meta.url);
const read = (path) => readFile(new URL(path, root), 'utf8');

test('Past-question Add Material uses a durable, idempotent CBT import job', async () => {
  const admin = await read('api/admin.js');
  const migration = await read('supabase/migrations/20261229130000_past_question_direct_cbt_import_jobs.sql');
  const preserveMigration = await read('supabase/migrations/20261229131500_past_question_import_preserve_mixed_material_status.sql');
  assert.match(preserveMigration, /preserve_material_status boolean not null default false/);
  assert.match(admin, /async function enqueuePastQuestionImportJob\(material, course, options\)/);
  assert.match(admin, /past_question_import_jobs\?on_conflict=material_id/);
  assert.match(admin, /async function processPastQuestionImportJobs\(limit\)/);
  assert.match(admin, /next_chunk:nextChunk/);
  assert.match(migration, /unique\(material_id\)/);
  assert.match(migration, /status in \('pending','running','done','failed'\)/);
});

test('Past-question extraction preserves source wording, validates answers/options, and saves to the exact course bank', async () => {
  const admin = await read('api/admin.js');
  assert.match(admin, /Extract existing examination questions from the source exactly/);
  assert.match(admin, /If no key is supplied, solve the question independently/);
  assert.match(admin, /never guess/);
  assert.match(admin, /sourceKey\.includes\(quoteKey\)/);
  assert.match(admin, /stemCoverage<0\.55\|\|!optionCoverage/);
  assert.match(admin, /course_id:String\(course\.id\),question:question,options:options,correct_index:correct/);
  assert.match(admin, /source_material_id:materialId,source_quote:quote/);
  assert.match(admin, /ai_generated:false,is_active:true/);
  assert.match(admin, /known\.has\(questionKey\)/);
});

test('Past-question import has bounded resumable batches and records inserted and duplicate counts', async () => {
  const admin = await read('api/admin.js');
  assert.match(admin, /processedThisPass<1/);
  assert.match(admin, /Math\.ceil\(sourceText\.length\/6500\)/);
  assert.match(admin, /another_past_question_import_is_active/);
  assert.match(admin, /inserted_count:insertedCount,duplicate_count:duplicateCount/);
  assert.match(admin, /status:'done',next_chunk:totalChunks/);
  assert.match(admin, /async run_past_question_imports\(req\)/);
});

test('Students see course-mapped R2 PDFs in their course groups; admin retains the past-question import report', async () => {
  const learn = await read('learn.js');
  const materials = await read('materials.html');
  const catalog = await read('src/handlers/materials-catalog.mjs');
  const adminPage = await read('admin/admin.html');
  assert.doesNotMatch(catalog, /titleOnlyPast/);
  assert.doesNotMatch(learn, /loadGeneralPdfMaterials|generalPdfMaterials/);
  assert.doesNotMatch(materials, /All available course PDFs|learnGeneralPdfMaterials/);
  assert.match(learn, /async function loadCoursePdfMaterials\(\)/);
  assert.match(learn, /courseMaterials=\(result\.data\|\|\[\]\)\.filter/);
  assert.doesNotMatch(materials, /data-category="Past questions"/);
  assert.match(adminPage, /past_import_extracted/);
  assert.match(adminPage, /Duplicates skipped/);
  assert.match(adminPage, /Duplicates skipped/);
});


test('Mixed summary-and-past-question PDFs import their exam questions while retaining the learning PDF', async () => {
  const admin = await read('api/admin.js');
  assert.match(admin, /function hasPastQuestionContent\(mat, documentText\)/);
  assert.ok(admin.includes(String.raw`const titleSignal = /\b(past questions?`));
  assert.match(admin, /enqueuePastQuestionImportJob\(mat,course,\{preserveMaterialStatus:true\}\)/);
  assert.match(admin, /category !== 'Past questions' && !containsPastQuestionContent/);
  assert.match(admin, /if \(!job\.preserve_material_status\) await setStatus/);
  assert.match(admin, /const pastImportJobs = \(await sb\('\/rest\/v1\/past_question_import_jobs/);
});

test('PDF question-bank controls route past-question sources to direct CBT import instead', async () => {
  const admin = await read('api/admin.js');
  const worker = await read('src/index.mjs');
  assert.match(worker, /action: "run_past_question_imports"/);
  const start = admin.slice(admin.indexOf('async pdf_question_bank_start_course'), admin.indexOf('async content_duplicates_scan'));
  assert.match(start, /enqueuePastQuestionImportJob\(pastPdf,course\)/);
  assert.match(start, /past_import_queued/);
});
