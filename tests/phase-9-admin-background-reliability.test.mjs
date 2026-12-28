import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const admin = await readFile(new URL("../api/admin.js", import.meta.url), "utf8");
const worker = await readFile(new URL("../src/index.mjs", import.meta.url), "utf8");
const wrangler = await readFile(new URL("../wrangler.jsonc", import.meta.url), "utf8");

test("question scheduler lease outlives every individual job lease", () => {
  const budget = Number((admin.match(/const RUN_BUDGET_MS\s*=\s*(\d+)/) || [])[1]);
  const workerExtra = Number((admin.match(/const WORKER_LOCK_MS\s*=\s*RUN_BUDGET_MS \+ (\d+)/) || [])[1]);
  const pdfExtra = Number((admin.match(/const JOB_LOCK_MS\s*=\s*RUN_BUDGET_MS \+ (\d+)/) || [])[1]);
  const courseExtra = Number((admin.match(/const COURSE_JOB_LOCK_MS\s*=\s*RUN_BUDGET_MS \+ (\d+)/) || [])[1]);
  assert.ok(Number.isFinite(budget) && Number.isFinite(workerExtra), "global worker lease must be explicit");
  assert.ok(workerExtra > pdfExtra && workerExtra > courseExtra, "global lease must outlive both PDF and course job leases");
  assert.ok(budget + workerExtra > 100000, "global lease must cover the bounded worker processing window");
  assert.match(admin, /Date\.now\(\) - started < 100000/);
  assert.match(admin, /Only this invocation may release its own global lease/);
  assert.match(admin, /owner_token=eq\.' \+ enc\(workerToken\)/);
});

test("scheduled question jobs run before material upload extraction", () => {
  const start = admin.indexOf("async run_jobs(req)");
  const end = admin.indexOf("async quality_review_status", start);
  assert.ok(start >= 0 && end > start);
  const worker = admin.slice(start, end);
  assert.ok(worker.indexOf("const result = await processJobs") < worker.indexOf("processMaterialUploadJobs(1)"));
  assert.match(worker, /if \(!result\.skipped && Number\(result\.worked \|\| 0\) === 0 && Number\(result\.queued \|\| 0\) === 0 && Number\(result\.running \|\| 0\) === 0\)/);
});

test("question scheduler recovers leftover running jobs under the global lease", () => {
  const start = admin.indexOf("const abandonedJobs =");
  const end = admin.indexOf("const maxParallel =", start);
  assert.ok(start >= 0 && end > start);
  const recovery = admin.slice(start, end);
  assert.match(recovery, /status=eq\.running/);
  assert.doesNotMatch(recovery, /locked_until\.is\.null/);
  assert.match(recovery, /status: 'pending'/);
  assert.match(admin, /const WORKER_LOCK_MS = RUN_BUDGET_MS \+ 20000/);
});

test("Cloudflare schedules keep course jobs, PDF banks, community sync and daily tasks isolated", () => {
  assert.match(wrangler, /"\* \* \* \* \*"/);
  assert.match(wrangler, /"\*\/2 \* \* \* \*"/);
  assert.match(wrangler, /"\*\/5 \* \* \* \*"/);
  assert.match(wrangler, /"0 7 \* \* \*"/);
  assert.match(worker, /controller\.cron === "\* \* \* \* \*"/);
  assert.match(worker, /action: "run_pdf_question_banks"/);
  assert.match(worker, /controller\.cron === "\*\/5 \* \* \* \*"/);
  assert.match(worker, /controller\.cron !== "0 7 \* \* \*"/);
  assert.match(worker, /action: "run_jobs"/);
});

test("queue claims remain atomic and abandoned work is checkpoint-recoverable", () => {
  assert.match(admin, /status=in\.\(pending,running\)&and=\(or\(locked_until\.is\.null,locked_until\.lt\./);
  assert.match(admin, /status: 'pending',[\s\S]{0,120}locked_until: null/);
  assert.match(admin, /stale_recovered: staleRecovered/);
  assert.match(admin, /Promise\.allSettled\(claimedJobs\.map\(runClaimedJob\)\)/);
});
