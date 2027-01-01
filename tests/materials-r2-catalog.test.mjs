import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const root = new URL("../", import.meta.url);
const read = path => readFile(new URL(path, root), "utf8");

test("student Materials catalogue exposes mapped and pending-review PDFs only when their R2 objects exist", async () => {
  const handler = await read("src/handlers/materials-catalog.mjs");
  const index = await read("src/index.mjs");
  assert.ok(index.includes('incomingUrl.pathname === "/api/materials"'));
  assert.ok(handler.includes("FROM course_materials m LEFT JOIN courses c ON c.id=m.course_id"));
  assert.ok(handler.includes("WHERE m.status IN ('mapped','pending_review')"));
  assert.ok(handler.includes("bucket.head(key)"));
  assert.ok(handler.includes("review_status:String(row.status||\"pending_review\")"));
  assert.ok(handler.includes("material:materials[0]"));
  assert.ok(handler.includes('course:String(row.course_code||"")'));
  assert.ok(handler.includes('crypto.createHmac("sha256",secret)'));
  assert.ok(handler.includes('update("read|"+key)'));
  assert.ok(handler.includes("safeCourseMaterialKey"));
  assert.ok(handler.includes("TURSO_DATABASE_URL"));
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
  assert.doesNotMatch(learn, /db\.from\(|db\.rpc\(/);
});
