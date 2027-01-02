import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const root = new URL("../", import.meta.url);
const read = path => readFile(new URL(path, root), "utf8");

test("R2 topic extraction is scheduled, resumable and restricted to draft content", async () => {
  const admin = await read("api/admin.js");
  const worker = await read("src/index.mjs");
  const wrangler = await read("wrangler.jsonc");
  const extractor = await read("api/academic-topic-extraction.js");
  const migration = await read("migrations/0029_academic_topic_extraction_state.sql");
  assert.match(wrangler, /"\*\/10 \* \* \* \*"/);
  assert.match(worker, /controller\.cron === "\*\/10 \* \* \* \*"/);
  assert.match(worker, /action: "turso_academic_extract_draft_topics", limit: 1/);
  assert.match(admin, /turso_academic_extract_draft_topics'\]\.includes\(b\.action\).*req\.internalCron/);
  assert.match(admin, /if \(!req\.cronOk\) \{ const actor=await requireAuth\(req\); requireMain\(actor\); \}/);
  assert.match(admin, /academic_topic_extraction_state/);
  assert.match(migration, /next_offset INTEGER NOT NULL DEFAULT 0/);
  assert.match(migration, /status TEXT NOT NULL DEFAULT 'pending'/);
  assert.match(extractor, /m\.status='pending_review' AND m\.course_id IS NOT NULL/);
  assert.match(extractor, /'draft'/);
  assert.match(extractor, /INSERT INTO course_topics/);
  assert.match(extractor, /INSERT INTO topic_subtopics/);
  assert.doesNotMatch(extractor, /UPDATE questions|INSERT INTO questions/);
  assert.match(extractor, /preview: \[\]/);
  assert.match(extractor, /topic_evidence/);
  assert.match(extractor, /\\u0000-\\u001F\\u007F-\\u009F/);
  assert.match(extractor, /source_etag/);
  const runner = await read("scripts/extract-r2-draft-topics.mjs");
  assert.match(runner, /const apply = process\.env\.APPLY === "true"/);
  assert.match(runner, /GITHUB_EVENT_NAME/);
  assert.match(runner, /IMPORT_DRAFTS_APPROVED/);
  assert.match(runner, /topic-extraction-preview\.json/);
  assert.match(runner, /topic-extraction-import-report\.json/);
  assert.match(runner, /published_records: 0/);
});
