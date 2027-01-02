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

test("Materials landing page keeps PDFs inside their verified course groups", async () => {
  const html = await read("materials.html");
  const learn = await read("learn.js");
  assert.doesNotMatch(html, /learnGeneralPdfMaterials|All available course PDFs/);
  assert.doesNotMatch(learn, /loadGeneralPdfMaterials|generalPdfMaterials/);
  assert.match(learn, /async function loadCoursePdfMaterials\(\)/);
  assert.match(learn, /courseMaterials=\(result\.data\|\|\[\]\)\.filter/);
  assert.match(learn, /levelCourses=courses\\.filter\\(c=>Array\\.isArray\\(c\\.offering_levels\\)&&c\\.offering_levels\\.map\\(normalizeLevel\\)\\.includes\\(n\\)\\)/);
  assert.match(html, /learn\.js\?v=20270102-level-course-pdf-groups-v8/);
  assert.doesNotMatch(learn, /db\.from\(|db\.rpc\(/);
});
