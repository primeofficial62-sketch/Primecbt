import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const migration = readFileSync(new URL("../supabase/migrations/20261226160000_basic_premium_feature_trials.sql", import.meta.url), "utf8");
const sharedAiMigration = readFileSync(new URL("../supabase/migrations/20261227170000_prime_shared_ai_daily_allowance.sql", import.meta.url), "utf8");
const worker = readFileSync(new URL("../src/index.mjs", import.meta.url), "utf8");
const chat = readFileSync(new URL("../ai-assistant-chat.js", import.meta.url), "utf8");
const pdf = readFileSync(new URL("../src/handlers/explain.mjs", import.meta.url), "utf8");
const moreDetails = readFileSync(new URL("../index.ts", import.meta.url), "utf8");

test("Basic users receive one shared three-use daily allowance across all AI tools", () => {
  assert.match(migration, /v_basic_limits := coalesce\(v_limits -> 'basic'/);
  assert.match(migration, /jsonb_build_object\('limit', 3, 'period', 'day'\)/);
  assert.match(migration, /array\[v_feature\]/);
  assert.match(migration, /premium_usage_events/);
  assert.match(sharedAiMigration, /hashtextextended\(v_uid::text \|\| ':ai_daily',0\)/);
  assert.match(sharedAiMigration, /feature_key = any\(v_ai_features\)/);
  assert.match(sharedAiMigration, /from public\.ai_quota_ledger/);
  assert.match(sharedAiMigration, /coalesce\(v_limits -> 'basic' -> 'ai'/);
});

test("Basic trial enables wired metered features while preserving admin-disabled global switches", () => {
  assert.match(migration, /v_basic := jsonb_set\(v_basic, array\[v_feature\], 'true'::jsonb, true\)/);
  assert.match(migration, /if not \(v_global \? v_feature\) then/);
  assert.match(migration, /v_global := jsonb_set\(v_global, array\[v_feature\], 'true'::jsonb, true\)/);
});

test("Trial reset uses Lagos midnight and PDF explanations retain detailed output", () => {
  assert.match(migration, /date_trunc\('day',now\(\) at time zone 'Africa\/Lagos'\) at time zone 'Africa\/Lagos'/);
  assert.match(pdf, /normally 600-850 words for a content-rich page/);
  assert.match(pdf, /maxOutputTokens: 3200/);
  assert.match(moreDetails, /about 600-800 words/);
});

test("AI trial exhaustion explains the daily reset without exposing Premium upsells", () => {
  assert.match(worker, /free AI uses across PRIME CBT today/);
  assert.doesNotMatch(worker, /Upgrade to PRIME CBT Pro or Elite/);
  assert.match(chat, /err && err\.code === 'PREMIUM_USAGE_LIMIT_REACHED'/);
  assert.doesNotMatch(chat, /Upgrade to PRIME CBT|premium\\.html/);
  assert.match(chat, /premium\.html/);
});

test("PDF AI uses the same shared three-use allowance and Premium bypass as every other AI tool", () => {
  assert.match(pdf, /reserve_ai_explanation/);
  assert.match(pdf, /finish_ai_explanation/);
  assert.match(pdf, /all 3 free AI uses across PRIME CBT today/);
  assert.match(sharedAiMigration, /feature_key = any\(v_ai_features\)/);
  assert.match(sharedAiMigration, /perform pg_advisory_xact_lock\(hashtextextended\(uid::text \|\| ':ai_daily',0\)\)/);
});

test("Each deliberate PDF AI request consumes a trial, including cached explanations", () => {
  const reserveAt = pdf.indexOf('reserve_ai_explanation');
  const cacheAt = pdf.indexOf('page_explanations?select=explanation,file_url');
  assert.ok(reserveAt >= 0 && cacheAt > reserveAt, "quota must be reserved before returning a cached answer");
  assert.match(pdf, /await settleQuota\(true\);\s*return json\(\{ explanation: hit\.explanation, cached: true, quota: quotaInfo \}\)/);
  assert.doesNotMatch(pdf, /Explanations are free for every signed-in student/);
  assert.doesNotMatch(pdfReaderUi, /explainCache\.has\(ck\).*showAnswer\(explainCache\.get\(ck\)\); return/);
  assert.match(pdf, /"explain", "more", "simpler", "example", "question", "solve"/);
  assert.match(pdfReaderUi, /Every explicit page-explanation action uses the same server quota/);
});

const accessMigration = readFileSync(new URL("../supabase/migrations/20261226170000_basic_premium_feature_access_status.sql", import.meta.url), "utf8");
test("Basic tier can access only the features explicitly enabled for its trial", () => {
  assert.match(accessMigration, /and \(tier = 'basic' or has_access\)/);
  assert.match(accessMigration, /activity_limits -> feature_key/);
});

const pdfReaderUi = readFileSync(new URL("../pdf-reader.html", import.meta.url), "utf8");
const materialDetailsUi = readFileSync(new URL("../material-details.html", import.meta.url), "utf8");
const gpaPlannerUi = readFileSync(new URL("../gpa-cgpa-planner.html", import.meta.url), "utf8");
test("Non-AI metered Basic feature limits use neutral daily-reset notices", () => {
  assert.match(pdfReaderUi, /3 free reading-progress sync trials for today/);
  assert.match(pdfReaderUi, /3 free offline-download trials for today/);
  assert.match(materialDetailsUi, /3 free offline-download trials for today/);
  assert.match(gpaPlannerUi, /3 free GPA and CGPA Planner trials for today/);
  assert.doesNotMatch(gpaPlannerUi, /Upgrade to PRIME CBT Pro or Elite/);
  assert.doesNotMatch(pdfReaderUi, /Upgrade to PRIME CBT Pro or Elite/);
  assert.doesNotMatch(materialDetailsUi, /Upgrade to PRIME CBT Pro or Elite/);
});
