import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const admin = await readFile(new URL("../api/admin.js", import.meta.url), "utf8");
const worker = await readFile(new URL("../src/index.mjs", import.meta.url), "utf8");
const wrangler = await readFile(new URL("../wrangler.jsonc", import.meta.url), "utf8");

test("question scheduler lease outlives the maximum bounded worker pass", () => {
  const lease = Number((admin.match(/const WORKER_LOCK_MS\s*=\s*(\d+)/) || [])[1]);
  assert.ok(Number.isFinite(lease), "global worker lease must be explicit");
  assert.ok(lease > 100000, "global lease must outlive the 100-second job processing window");
  assert.ok(lease < 120000, "global lease must expire before the next two-minute scheduler tick");
  assert.match(admin, /Date\.now\(\) - started < 100000/);
  assert.match(admin, /Only this invocation may release its own global lease/);
  assert.match(admin, /owner_token=eq\.' \+ enc\(workerToken\)/);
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
