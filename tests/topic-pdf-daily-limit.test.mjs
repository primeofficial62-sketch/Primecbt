import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const migration = readFileSync(new URL("../supabase/migrations/20261225103000_basic_topic_and_pdf_ai_daily_allowances.sql", import.meta.url), "utf8");
const questionCap = readFileSync(new URL("../supabase/migrations/20261203160000_basic_practice_question_cap.sql", import.meta.url), "utf8");
const perFeatureMigration = readFileSync(new URL("../supabase/migrations/20261228190000_prime_per_feature_daily_ai_quotas.sql", import.meta.url), "utf8");
const quota = readFileSync(new URL("../quota.js", import.meta.url), "utf8");
const cbt = readFileSync(new URL("../cbt.html", import.meta.url), "utf8");
const pdfHandler = readFileSync(new URL("../src/handlers/explain.mjs", import.meta.url), "utf8");
const worker = readFileSync(new URL("../src/index.mjs", import.meta.url), "utf8");
const moreDetails = readFileSync(new URL("../index.ts", import.meta.url), "utf8");

test("Basic Topic Practice is limited to three attempts per Lagos day and ten questions per session", () => {
  assert.match(migration, /plan = 'free' and feature = 'topic'[\s\S]*?daily_limit = 3/);
  assert.match(questionCap, /max_questions = 10/);
  assert.doesNotMatch(cbt, /Upgrade to Premium|premium[.]html/);
  assert.match(cbt, /all 3 free topic-practice attempts for today/);
});

test("PDF reader AI actions use their own three-per-day feature allowance and Premium bypass", () => {
  assert.match(perFeatureMigration, /pool='ai_pdf_explanations'/);
  assert.match(perFeatureMigration, /public\.ai_quota_ledger/);
  assert.match(pdfHandler, /page_explanations/);
  assert.match(pdfHandler, /D1 Gemini key lookup failed/);
  assert.match(pdfHandler, /current Auth and D1 services/);
  assert.doesNotMatch(pdfHandler, /prime_premium_feature_allowed|reserve_ai_explanation|finish_ai_explanation/);
  assert.match(moreDetails, /prime_premium_feature_allowed/);
  assert.match(moreDetails, /crypto\.randomUUID\(\)/);
  assert.match(worker, /PDF-reader AI uses the shared reserve\/settle daily allowance/);
});

test("Daily AI limit prompt keeps the free reset message without exposing plan details", () => {
  assert.doesNotMatch(quota, /Explore Pro & Elite|premium\.html|Upgrade to Pro or Elite/);
  assert.match(quota, /midnight \(Lagos time\)/);
  assert.match(quota, /showAiLimit/);
});
