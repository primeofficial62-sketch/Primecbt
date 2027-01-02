import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const admin = fs.readFileSync(new URL("../api/admin.js", import.meta.url), "utf8");

test("Admin storage usage reads D1 and R2, never the retired Supabase database", () => {
  const start = admin.indexOf("async function collectStorageUsage()");
  const end = admin.indexOf("\n\nasync function findLearningTopicDuplicateGroups()", start);
  assert.ok(start >= 0 && end > start, "storage usage implementation should exist");
  const block = admin.slice(start, end);
  assert.match(block, /workerEnv\.DB/);
  assert.match(block, /PRAGMA page_count/);
  assert.match(block, /PRAGMA page_size/);
  assert.match(block, /workerEnv\.PDF_BUCKET/);
  assert.match(block, /bucket\.list\(/);
  assert.doesNotMatch(block, /sb\(['"]\/rest\/v1\//);
});

test("Admin storage quota settings are saved to the existing D1 admin_settings table", () => {
  const start = admin.indexOf("async storage_quota_update");
  const end = admin.indexOf("\n  },", start);
  assert.ok(start >= 0 && end > start, "storage quota update action should exist");
  const block = admin.slice(start, end);
  assert.match(block, /INSERT INTO admin_settings/);
  assert.match(block, /ON CONFLICT\(key\) DO UPDATE/);
  assert.doesNotMatch(block, /sb\(['"]\/rest\/v1\//);
});
