import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const root = new URL("../", import.meta.url);
const read = path => readFile(new URL(path, root), "utf8");

test("student Materials catalogue reads mapped and unassigned review-ready PDFs from D1 and signs R2 URLs", async () => {
  const handler = await read("src/handlers/materials-catalog.mjs");
  const index = await read("src/index.mjs");
  assert.ok(index.includes('incomingUrl.pathname === "/api/materials"'));
  assert.ok(handler.includes("FROM material_registry m LEFT JOIN courses c ON c.id=m.course_id"));
  assert.ok(handler.includes("WHERE m.status='pending_review'"));
  assert.ok(handler.includes('requestedId ? "AND m.id=? " : ""'));
  assert.ok(handler.includes("return json({ ok: true, material: materials[0] })"));
  assert.ok(handler.includes('requestedId ? "AND m.id=? " : ""'));
  assert.ok(handler.includes("return json({ ok: true, material: materials[0] })"));
  assert.ok(handler.includes("course: String(row.course_code || \"\""));
  assert.ok(handler.includes('crypto.createHmac("sha256", secret)'));
  assert.ok(handler.includes('"read|" + key'));
  assert.ok(handler.includes("safeCourseMaterialKey"));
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
