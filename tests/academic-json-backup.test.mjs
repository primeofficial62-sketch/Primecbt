import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("GitHub academic backup exports only academic catalogue and question content", async () => {
  const script = await readFile(new URL("../scripts/export-turso-academic-backup.mjs", import.meta.url), "utf8");
  for (const table of ["institutions","faculties","departments","programmes","academic_levels","courses","course_offerings","course_prerequisites","course_topics","topic_subtopics","question_categories","question_sources","question_sets","questions","question_options","question_set_items","question_category_links","course_materials","content_import_batches","content_external_ids"]) {
    assert.match(script, new RegExp('"' + table + '"'));
  }
  for (const forbidden of ["profiles","pro_payments","subscriptions","admin_settings","api_keys","student_profiles","auth.users"]) {
    assert.doesNotMatch(script, new RegExp('"' + forbidden.replace(".", "\\.") + '"'));
  }
  assert.doesNotMatch(script, /INSERT INTO|UPDATE\s+|DELETE FROM/);
  assert.match(script, /table_sha256/);
  assert.match(script, /record_counts/);
  assert.match(script, /backups\/academic-catalogue\/prime-cbt-academic-content\.json/);
});

test("GitHub backup workflow runs daily and commits only changed academic JSON", async () => {
  const workflow = await readFile(new URL("../.github/workflows/backup-turso-academic-catalogue.yml", import.meta.url), "utf8");
  assert.match(workflow, /cron: "0 \*\/6 \* \* \*"/);
  assert.match(workflow, /workflow_dispatch/);
  assert.match(workflow, /workflow_run:/);
  assert.match(workflow, /PRIME CBT R2 Course Material Mapping/);
  assert.match(workflow, /PRIME CBT R2 D1 Registry Synchronization/);
  assert.match(workflow, /contents: write/);
  assert.match(workflow, /git diff --cached --quiet/);
  assert.match(workflow, /TURSO_DATABASE_URL/);
  assert.match(workflow, /TURSO_AUTH_TOKEN/);
});
