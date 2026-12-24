import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const admin = await readFile(new URL("../api/admin.js", import.meta.url), "utf8");
const worker = await readFile(new URL("../src/index.mjs", import.meta.url), "utf8");
const wrangler = await readFile(new URL("../wrangler.jsonc", import.meta.url), "utf8");
const adminPage = await readFile(new URL("../admin/admin.html", import.meta.url), "utf8");

test("PDF practice banks have a dedicated scheduled worker and durable queue claim", () => {
  assert.match(admin, /async function processPdfQuestionBankJobs\(limit\)/);
  assert.match(admin, /pdf_question_bank_jobs\?select=id,bank_id,status,attempts/);
  assert.match(admin, /status=in\.\(pending,running\)/);
  assert.match(admin, /locked_until:new Date\(Date\.now\(\)\+90000\)/);
  assert.match(admin, /async run_pdf_question_banks\(req\)/);
  assert.match(worker, /controller\.cron === "\* \* \* \* \*"/);
  assert.match(worker, /action: "run_pdf_question_banks"/);
  assert.match(wrangler, /"\* \* \* \* \*"/);
});

test("PDF bank generation writes only source-verified questions and never exceeds 100", () => {
  assert.match(admin, /const PDF_BANK_TARGET = 100/);
  assert.match(admin, /pdf_question_banks\?id=eq\.' \+ enc\(bank\.id\)/);
  assert.match(admin, /pdf_questions\?on_conflict=bank_id,question_hash/);
  assert.match(admin, /answer_index:mixed\.correct_index/);
  assert.match(admin, /normalizedSource\.includes\(quoteKey\)/);
  assert.match(admin, /question_hash:hash/);
  assert.match(admin, /const ready = actualCount === PDF_BANK_TARGET/);
  assert.match(admin, /status:ready\?'ready':'pending'/);
  assert.doesNotMatch(admin, /processPdfQuestionBankJobs[\s\S]{0,18000}from\('questions'\)/);
});

test("failed PDF banks can be requeued without discarding their already generated questions", () => {
  assert.match(admin, /failedPdfBankJobs/);
  assert.match(admin, /pdf_bank_jobs_retried:pdfBankJobsRetried/);
  assert.match(admin, /generated_count:actual,last_error:null/);
  assert.match(admin, /status:ready\\?'done':'pending',attempts:0/);
});

test("Add Material displays actual PDF reader bank progress separately from legacy questions", () => {
  assert.match(admin, /pdf_bank_summary/);
  assert.match(admin, /pdf_questions:pdfQuestionCounts/);
  assert.match(adminPage, /PDF reader practice bank/);
  assert.match(adminPage, /m\.pdf_questions/);
  assert.match(adminPage, /pdf_bank_jobs_retried/);
});
