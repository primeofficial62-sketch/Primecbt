import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const root = new URL("../", import.meta.url);
const read = path => readFile(new URL(path, root), "utf8");

test("student Materials catalogue lists every PDF object in R2, including unregistered and pending-review files", async () => {
  const handler = await read("src/handlers/materials-catalog.mjs");
  const index = await read("src/index.mjs");
  assert.ok(index.includes('incomingUrl.pathname === "/api/materials"'));
  assert.ok(handler.includes("FROM course_materials m LEFT JOIN courses c ON c.id=m.course_id"));
  assert.ok(handler.includes("WHERE m.storage_key LIKE 'course-materials/%'"));
  assert.ok(handler.includes('bucket.list({prefix:"course-materials/",limit:1000'));
  assert.ok(handler.includes('row?.status||(row?"pending_review":"unregistered")') || handler.includes('row?.status||(row?"pending_review":"unregistered")'));
  assert.ok(handler.includes('crypto.createHmac("sha256",secret)'));
  assert.ok(handler.includes('update("read|"+key)'));
  assert.ok(handler.includes("safeCourseMaterialKey"));
  assert.ok(handler.includes("TURSO_DATABASE_URL"));
  assert.ok(handler.includes('row?.id||("r2-"+crypto.createHash("sha256")'));
  assert.ok(handler.includes("displayTitle(key)"));
  assert.doesNotMatch(handler, /titleOnlyPast/);
  assert.ok(handler.includes('materials.find(item=>item.id===requestedId)'));
  const reader = await read("pdf-reader.html");
  assert.ok(reader.includes("fetch('/api/materials?id='"));
  assert.ok(!reader.includes("sb.from('materials'"));
  assert.ok(reader.includes("fileParam.startsWith('/api/material-pdf/')"));
  assert.ok(reader.includes('<script src="/prime-auth.js"></script>'));
  assert.ok(reader.includes("window.PrimeAuth && window.PrimeAuth.client"));
  assert.ok(!reader.includes("window.supabase.createClient"));
  assert.doesNotMatch(handler, /INSERT|UPDATE|DELETE FROM/);
});

test("Materials page uses shared Auth and loads the D1/Turso course and PDF catalogues", async () => {
  const html = await read("materials.html");
  const learn = await read("learn.js");
  assert.ok(html.includes("prime-auth.js"));
  assert.ok(html.includes("ndwoatgzmrsvedvgbrpe"));
  assert.ok(!html.includes("ibuqvaqlkpcqqreybiec"));
  assert.ok(learn.includes("window.PrimeAuth?.client"));
  assert.ok(learn.includes("fetch('/api/materials'"));
  assert.ok(learn.includes("fetch('/api/academic-courses?scope=materials'"));
  assert.ok(learn.includes("Open PDF"));
  assert.ok(learn.includes("loadGeneralPdfMaterials"));
  assert.ok(learn.includes("duplicate R2 copy"));
  assert.ok(learn.includes("metadata not registered yet"));
  assert.doesNotMatch(learn, /db\.from\(|db\.rpc\(/);
});
