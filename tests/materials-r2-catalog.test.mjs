import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const root = new URL("../", import.meta.url);
const read = path => readFile(new URL(path, root), "utf8");

test("student Materials catalogue reads only unassigned review-ready PDFs from D1 and signs R2 URLs", async () => {
  const handler = await read("src/handlers/materials-catalog.mjs");
  const index = await read("src/index.mjs");
  assert.match(index, /handleMaterialsCatalog/);
  assert.match(index, /incomingUrl\.pathname === "\\/api\\/materials"/);
  assert.match(handler, /FROM material_registry WHERE status='pending_review' AND course_id IS NULL/);
  assert.match(handler, /crypto\.createHmac\("sha256", secret\)/);
  assert.match(handler, /"read\\|" \+ key/);
  assert.match(handler, /safeCourseMaterialKey/);
  assert.match(handler, /course-materials/);
  assert.doesNotMatch(handler, /INSERT|UPDATE|DELETE FROM/);
});

test("Materials page uses shared new Auth and reads R2 PDF records through the Worker", async () => {
  const html = await read("materials.html");
  const learn = await read("learn.js");
  assert.match(html, /prime-auth\.js/);
  assert.match(html, /ndwoatgzmrsvedvgbrpe/);
  assert.doesNotMatch(html, /ibuqvaqlkpcqqreybiec/);
  assert.match(learn, /window\.PrimeAuth&&window\.PrimeAuth\.client/);
  assert.match(learn, /fetch\('\\/api\\/materials'/);
  assert.match(learn, /Open PDF/);
  assert.match(learn, /loadGeneralPdfMaterials/);
});
