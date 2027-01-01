import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const root = new URL("../", import.meta.url);
const read = path => readFile(new URL(path, root), "utf8");

test("student Materials catalogue reads reviewed Turso-mapped PDFs and signs R2 URLs", async () => {
  const handler = await read("src/handlers/materials-catalog.mjs");
  const index = await read("src/index.mjs");
  assert.ok(index.includes('incomingUrl.pathname === "/api/materials"'));
  assert.ok(handler.includes("FROM course_materials m LEFT JOIN courses c ON c.id=m.course_id"));
  assert.ok(handler.includes("WHERE m.status='mapped'"));
  assert.ok(handler.includes('+(requestedId?"AND m.id=? ":"")+"ORDER BY'));
  assert.ok(handler.includes("args:requestedId?[requestedId]:[]"));
  assert.match(handler, /return json\\(\\{\\s*ok:\\s*true,\\s*material:\\s*materials\\[0\\]\\s*\\}\\)/);
  assert.match(handler, /course:\\s*String\\(row\\.course_code\\s*\\|\\|\\s*""\\)/);
  assert.match(handler, /crypto\\.createHmac\\("sha256",\\s*secret\\)/);
  assert.ok(handler.includes('update("read|"+key)'));
  assert.ok(handler.includes("safeCourseMaterialKey"));
  assert.ok(handler.includes("TURSO_DATABASE_URL"));
  assert.doesNotMatch(handler, /INSERT|UPDATE|DELETE FROM/);
});

test("Materials page uses shared new Auth and reads R2 PDF records through the Worker", async () => {
  const html = await read("materials.html");
  const learn = await read("learn.js");
  assert.ok(html.includes("prime-auth.js"));
  assert.ok(html.includes("ndwoatgzmrsvedvgbrpe"));
  assert.ok(!html.includes("ibuqvaqlkpcqqreybiec"));
  assert.ok(learn.includes("window.PrimeAuth&&window.PrimeAuth.client"));
  assert.ok(learn.includes("fetch('/api/materials'"));
  assert.ok(learn.includes("Open PDF"));
  assert.ok(learn.includes("loadGeneralPdfMaterials"));
});
