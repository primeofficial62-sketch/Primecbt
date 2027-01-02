import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const root = new URL("../", import.meta.url);
const read = path => readFile(new URL(path, root), "utf8");

test("student Materials catalogue lists every PDF object in R2, including unregistered and pending-review files", async () => {
  const handler = await read("src/handlers/materials-catalog.mjs");
  const index = await read("src/index.mjs");
  assert.ok(index.includes('incomingUrl.pathname === "/api/materials"'));
  assert.match(handler, /bucket\.list\(\{prefix:"course-materials\/",limit:1000/);
  assert.match(handler, /result\.truncated/);
  assert.match(handler, /result\.cursor/);
  assert.match(handler, /FROM course_materials m LEFT JOIN courses c/);
  assert.match(handler, /WHERE m\.storage_key LIKE 'course-materials\/%'/);
  assert.match(handler, /row\?\.status\|\|\(row\?"pending_review":"unregistered"\)/);
  assert.match(handler, /displayTitle\(key\)/);
  assert.match(handler, /file_url:"\/api\/material-pdf\/"\+encodeURIComponent\(key\)/);
  assert.doesNotMatch(handler, /titleOnlyPast/);
  assert.doesNotMatch(handler, /INSERT|UPDATE|DELETE FROM/);
  assert.ok(handler.includes("TURSO_DATABASE_URL"));
  assert.ok(handler.includes('crypto.createHmac("sha256",secret)'));
  const reader = await read("pdf-reader.html");
  assert.ok(reader.includes("fetch('/api/materials?id='"));
  assert.ok(reader.includes("fileParam.startsWith('/api/material-pdf/')"));
  assert.ok(reader.includes('<script src="/prime-auth.js"></script>'));
  assert.ok(!reader.includes("window.supabase.createClient"));
});

test("Materials landing page shows all R2 PDFs independently of course selection", async () => {
  const html = await read("materials.html");
  const learn = await read("learn.js");
  const auth = learn.indexOf("user=session.user;learnResourcesAllowed=true;");
  const pdfLoad = learn.indexOf("await loadGeneralPdfMaterials();", auth);
  const courses = learn.indexOf("fetch('/api/academic-courses?scope=materials'", auth);
  assert.ok(auth >= 0 && pdfLoad > auth && courses > pdfLoad);
  assert.match(html, /id="learnGeneralPdfMaterials"/);
  assert.match(html, /All available course PDFs/);
  assert.match(html, /learn\\.js\\?v=20270102-level-course-pdf-groups-v7/);
  assert.ok(learn.includes("async function loadCoursePdfMaterials()"));
  assert.ok(learn.includes("learn-level-pdf-groups"));
  assert.ok(learn.includes("Also references:"));
  assert.ok(learn.includes("Other materials"));
  assert.ok(learn.includes("section.hidden=true"));
  assert.ok(learn.includes("courseMaterials=(result.data||[]).filter"));
  assert.doesNotMatch(learn, /db\.from\(|db\.rpc\(/);
});
