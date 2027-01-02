import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const read = path => readFile(new URL(path, import.meta.url), "utf8");

test("Phase 2 R2 topic extraction supports a no-write dry run", async () => {
  const extractor = await read("../api/academic-topic-extraction.js");
  const runner = await read("../scripts/extract-r2-draft-topics.mjs");
  assert.match(extractor, /dryRun = false/);
  assert.match(extractor, /would_create_topics/);
  assert.match(extractor, /would_create_subtopics/);
  assert.match(extractor, /if \(dryRun\)/);
  assert.match(runner, /const apply = process\.env\.APPLY === "true"/);
  assert.match(runner, /dryRun: !apply/);
  assert.match(runner, /NO_TURSO_WRITES_PERFORMED/);
});

test("Phase 2 topic extraction reads PDF bytes from R2 and writes only draft academic headings to Turso", async () => {
  const extractor = await read("../api/academic-topic-extraction.js");
  const runner = await read("../scripts/extract-r2-draft-topics.mjs");
  assert.match(extractor, /bucket\.get\(String\(material\.storage_key\)\)/);
  assert.match(extractor, /INSERT INTO course_topics/);
  assert.match(extractor, /INSERT INTO topic_subtopics/);
  assert.doesNotMatch(extractor, /UPDATE questions|INSERT INTO questions/);
  assert.match(runner, /r2\/buckets\//);
  assert.doesNotMatch(runner, /PRIME_CBT_D1_ID|api\/d1\/database|env\.DB/);
  assert.match(runner, /DRAFT_ONLY_TURSO_WRITES_PERFORMED/);
});

test("Phase 2 topic extraction is manual and cannot write on branch push", async () => {
  const workflow = await read("../.github/workflows/phase2-r2-topic-extraction.yml");
  assert.match(workflow, /workflow_dispatch:/);
  assert.doesNotMatch(workflow, /pull_request:|push:/);
  assert.match(workflow, /default: "false"/);
});
