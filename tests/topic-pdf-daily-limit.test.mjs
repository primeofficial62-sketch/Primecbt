import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const migration = readFileSync(new URL("../supabase/migrations/20261225103000_basic_topic_and_pdf_ai_daily_allowances.sql", import.meta.url), "utf8");
const sharedAiMigration = readFileSync(new URL("../supabase/migrations/20261227170000_prime_shared_ai_daily_allowance.sql", import.meta.url), "utf8");
const quota = readFileSync(new URL("../quota.js", import.meta.url), "utf8");
const cbt = readFileSync(new URL("../cbt.html", import.meta.url), "utf8");
const pdfHandler = readFileSync(new URL("../src/handlers/explain.mjs", import.meta.url), "utf8");
const worker = readFileSync(new URL("../src/index.mjs", import.meta.url), "utf8");
const moreDetails = readFileSync(new URL("../index.ts", import.meta.url), "utf8");

test("Basic Topic Practice is limited to three attempts per Lagos day", () => {
  assert.match(migration, /plan = 'free' and feature = 'topic'[\s\S]*?daily_limit = 3/);
  assert.match(cbt, /Topic attempts are reserved when the exam opens/);
  assert.match(cbt, /all 3 free topic-practice attempts for today/);
  assert.match(cbt, /'Upgrade to Premium',[\s\S]*?'premium\.html'/);
});

test("PDF reader AI actions draw from the same shared three-per-day AI allowance and Premium bypass", () => {
  assert.match(sharedAiMigration, /set value = jsonb_set/);
  assert.match(sharedAiMigration, /feature_key = any\(v_ai_features\)/);
  assert.match(sharedAiMigration, /public\.ai_quota_ledger/);
  assert.match(migration, /\{basic,ai_pdf_explanations\}[\s\S]*?'true'::jsonb/);
  assert.match(pdfHandler, /reserve_ai_explanation/);
  assert.match(pdfHandler, /finish_ai_explanation/);
  assert.match(pdfHandler, /all 3 free AI uses across PRIME CBT today/);
  assert.match(pdfHandler, /prime_premium_feature_allowed/);
  assert.match(moreDetails, /prime_premium_feature_allowed/);
  assert.match(moreDetails, /crypto\.randomUUID\(\)/);
  assert.match(worker, /PDF-reader AI uses the shared reserve\/settle daily allowance/);
  assert.match(sharedAiMigration, /:ai_daily/);
});

test("Daily limit prompts avoid Premium marketing and state Lagos midnight reset", () => {
  assert.doesNotMatch(quota, /Upgrade to Premium|PRIME CBT Premium includes|premium\\.html/);
  assert.match(quota, /midnight \(Lagos time\)/);
  assert.match(quota, /showAiLimit/);
});
