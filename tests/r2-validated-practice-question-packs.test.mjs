import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("R2 question-pack importer only imports complete validated packs as drafts", async () => {
  const script = await readFile(new URL("../scripts/import-r2-validated-practice-question-packs.mjs", import.meta.url), "utf8");
  assert.ok(script.includes('code:"AGX 211",expected:100'));
  assert.ok(script.includes('code:"ANP 101",expected:30'));
  assert.ok(script.includes("questions.size!==pack.expected||answers.size!==pack.expected"));
  assert.ok(script.includes("Object.keys(q.options).length!==4"));
  assert.ok(script.includes("raw.replace(/\\s*ANSWER\\s+KEY\\s*&\\s*EXPLANATIONS.*$/i,\"\" )") || script.includes("ANSWER\\s+KEY\\s*&\\s*EXPLANATIONS"));
  assert.ok(script.includes("Animal physiology ANSWER KEY & EXPLANATIONS"));
  assert.ok(script.includes("expectedLastOption!==\"Animal physiology\""));
  assert.ok(script.includes("'review'"));
  assert.ok(script.includes("'draft'"));
  assert.ok(script.includes("official_past_paper:false"));
  assert.doesNotMatch(script, /UPDATE questions SET status/);
  assert.doesNotMatch(script, /UPDATE question_sets SET status/);
});

test("R2 question-pack importer preserves source provenance and validates stable IDs", async () => {
  const script = await readFile(new URL("../scripts/import-r2-validated-practice-question-packs.mjs", import.meta.url), "utf8");
  assert.ok(script.includes("source_material_id"));
  assert.ok(script.includes("source_storage_key"));
  assert.ok(script.includes("question_set_items"));
  assert.ok(script.includes("INSERT OR IGNORE INTO question_sources"));
  assert.ok(script.includes("INSERT OR IGNORE INTO question_sets"));
});
