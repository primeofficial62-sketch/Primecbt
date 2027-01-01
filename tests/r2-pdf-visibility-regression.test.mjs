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

test("student R2 catalogue scans beyond the first 250 records and isolates per-object HEAD failures", async () => {
  const handler = await read("../src/handlers/materials-catalog.mjs");
  assert.match(handler, /m\.id LIMIT 1000/);
  assert.match(handler, /try\s*\{\s*const object=await bucket\.head\(key\);/);
  assert.match(handler, /One transient\/missing R2 object must not fail the entire student catalogue/);
});
