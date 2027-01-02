import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const read = path => readFile(new URL(path, import.meta.url), "utf8");

test("R2 PDF catalogue loads independently before academic course lookup", async () => {
  const learn = await read("../learn.js");
  const auth = learn.indexOf("user=session.user;learnResourcesAllowed=true;");
  const pdfLoad = learn.indexOf("await loadGeneralPdfMaterials();", auth);
  const courses = learn.indexOf("fetch('/api/academic-courses?scope=materials'", auth);
  assert.ok(auth >= 0 && pdfLoad > auth && courses > pdfLoad);
  assert.ok(!learn.includes("renderLevels();await loadGeneralPdfMaterials();"));
});

test("student R2 catalogue paginates the actual bucket inventory instead of trusting registry rows", async () => {
  const handler = await read("../src/handlers/materials-catalog.mjs");
  assert.match(handler, /bucket\.list\(\{prefix:"course-materials\/",limit:1000/);
  assert.match(handler, /result\.truncated/);
  assert.match(handler, /result\.cursor/);
  assert.match(handler, /WHERE m\.storage_key LIKE 'course-materials\/%'/);
  assert.match(handler, /row\?\.status\|\|\(row\?"pending_review":"unregistered"\)/);
  assert.match(handler, /displayTitle\(key\)/);
  assert.doesNotMatch(handler, /titleOnlyPast/);
});
