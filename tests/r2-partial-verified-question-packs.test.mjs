import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("partial R2 question importer is evidence-limited and draft-only", async () => {
  const script = await readFile(new URL("../scripts/import-r2-partial-verified-question-packs.mjs", import.meta.url), "utf8");
  assert.match(script, /PHY 103/);
  assert.match(script, /GEO 101/);
  assert.match(script, /CHM 101/);
  assert.match(script, /parseQuestions/);
  assert.match(script, /parseAnswers/);
  assert.match(script, /keys\.join\(""\) !== "ABCD"/);
  assert.match(script, /if \(apply &&/);
  assert.match(script, /GITHUB_EVENT_NAME/);
  assert.match(script, /IMPORT_DRAFTS_APPROVED/);
  assert.match(script, /status: "review"/);
  assert.match(script, /question_set_status: "draft"/);
  assert.match(script, /report.failed_packs\+\+/);
  assert.match(script, /official_past_paper: false/);
  assert.match(script, /PUBLISHED_QUESTIONS/);
  assert.match(script, /R2_PARTIAL_QUESTION_PACK_REVIEW/);
  assert.match(script, /report\.failed_packs/);
  assert.match(script, /let parsedStats = \{\}/);
  assert.match(script, /...parsedStats/);
  assert.match(script, /valid_question_numbers/);
  assert.match(script, /answers\.size > pack\.expectedAnswers/);
  assert.doesNotMatch(script, /UPDATE questions SET status|UPDATE question_sets SET status/);
});

test("partial R2 import workflow is staging-only and requires an explicit import commit marker", async () => {
  const workflow = await readFile(new URL("../.github/workflows/phase2-r2-partial-question-import.yml", import.meta.url), "utf8");
  assert.match(workflow, /phase2\/turso-academic-content-completion/);
  assert.match(workflow, /\[import-partial-question-packs\]/);
  assert.match(workflow, /APPLY:/);
  assert.match(workflow, /workflow_dispatch/);
  assert.doesNotMatch(workflow, /branches:\s*\[main\]/);
});

// User-authorised draft-only import run: 2 January 2027. No questions are published.
