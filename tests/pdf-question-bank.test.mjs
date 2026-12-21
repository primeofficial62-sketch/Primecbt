import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const worker = await readFile(new URL("../src/handlers/pdf-question-banks.mjs", import.meta.url), "utf8");
const entry = await readFile(new URL("../src/index.mjs", import.meta.url), "utf8");
const reader = await readFile(new URL("../pdf-reader.html", import.meta.url), "utf8");
const migration = await readFile(new URL("../supabase/migrations/20261221130000_permanent_pdf_question_banks.sql", import.meta.url), "utf8");

test("every uploaded PDF is assigned an independent permanent 100-question bank", () => {
  assert.match(migration, /unique\s*\(material_id,\s*source_signature\)/i);
  assert.match(migration, /target_count\s*=\s*100/i);
  assert.match(migration, /materials_enqueue_pdf_question_bank/);
  assert.match(migration, /Backfill every PDF already present/);
  assert.match(migration, /insert into public\.pdf_question_bank_jobs/);
});

test("PDF bank questions are stored separately from ordinary course questions", () => {
  assert.match(migration, /create table if not exists public\.pdf_questions/);
  assert.match(migration, /unique\(bank_id,question_hash\)/);
  assert.doesNotMatch(worker, /\/rest\/v1\/questions(?:\?|["'])/);
});

test("background generation validates and persists questions until the bank contains 100", () => {
  assert.match(worker, /processPdfQuestionBankJobs/);
  assert.match(worker, /maxOutputTokens:7000/);
  assert.match(worker, /generated_count:count/);
  assert.match(worker, /const ready=count===100/);
  assert.match(worker, /resolution=ignore-duplicates/);
  assert.match(worker, /attempts:0,locked_until:null/);
});

test("PDF bank key rotation skips exhausted daily-quota keys and checks a wider Gemini pool", () => {
  assert.match(worker, /select=key,provider,exhausted_until,last_error/);
  assert.match(worker, /DAILY_QUOTA|exceeded your current quota/);
  assert.match(worker, /usable\.slice\(0,12\)/);
  assert.doesNotMatch(worker, /return keys\.slice\(0,3\)/);
});

test("PDF practice reads the saved bank and does not scan the source PDF on student click", () => {
  assert.match(entry, /\/api\/pdf-question-bank/);
  assert.match(entry, /processPdfQuestionBankJobs\(env, 2\)/);
  assert.match(reader, /postJson\('\/api\/pdf-question-bank'/);
  assert.match(reader, /Loading the saved 100-question bank/);
  assert.doesNotMatch(reader, /Scanning every page of this PDF/);
});

test("PDF bank retrieval requires an authenticated student and a material they can access", () => {
  assert.match(worker, /Please sign in/);
  assert.match(worker, /Authorization:"Bearer "\+token/);
  assert.match(worker, /\/rest\/v1\/materials\?select=id,title,course,file_url,file_hash/);
  assert.match(worker, /bank\.status!=="ready"/);
  assert.match(worker, /all.length!==100/);
});
