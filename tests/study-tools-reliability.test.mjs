import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const read = (path) => readFile(new URL("../" + path, import.meta.url), "utf8");

test("PDF reader exposes study actions only after a PDF has actually opened", async () => {
  const html = await read("pdf-reader.html");
  assert.match(html, /const studyReady = !!pdfDoc && totalPages > 0 && !!material && !!material\.id/);
  assert.match(html, /let data = await response\.json\(\)/);
  assert.doesNotMatch(html, /const data = await response\.json\(\)[\s\S]{0,900}data = \{ \.\.\.data, flashcards \}/);
});

test("study-tools API generates and validates material flashcards", async () => {
  const handler = await read("src/handlers/study-tools.mjs");
  assert.match(handler, /if \(action === "flashcards"\)/);
  assert.match(handler, /Create 8 to 12 high-quality active-recall flashcards/);
  assert.match(handler, /flashcards\.length < 4/);
  assert.match(handler, /return json\(\{ title: mat\.title \|\| "Material", clipped: materialText\.length >= MAX_CHARS, flashcards \}\)/);
});

test("study-tools API recognises extensionless and signed R2 PDFs by content", async () => {
  const handler = await read("src/handlers/study-tools.mjs");
  assert.match(handler, /const isPdf = extension === "pdf" \|\| mimeType\.includes\("application\/pdf"\)/);
  assert.match(handler, /const pdfSignature = bytes\[0\] === 0x25 && bytes\[1\] === 0x50 && bytes\[2\] === 0x44 && bytes\[3\] === 0x46/);
  assert.match(handler, /if \(isPdf && !pdfSignature\)/);
  assert.match(handler, /const download = await fetch\(mat\.file_url[\s\S]{0,1000}const isPdf = extension === "pdf"/);
});

test("AI Learning Tools supports extensionless R2 materials and its clean Cloudflare route", async () => {
  const page = await read("ai-learning-tools.html");
  const worker = await read("src/index.mjs");
  assert.match(page, /sb\.from\("materials"\)\.select\("\*"\)/);
  assert.match(page, /m\.file_type\|\|m\.mime_type/);
  assert.match(worker, /Let Cloudflare Assets resolve clean URLs itself/);
  assert.match(worker, /assetResponse = await env\.ASSETS\.fetch\(request\)/);
  assert.doesNotMatch(worker, /assetUrl\.pathname = "\/ai-learning-tools\.html"/);
  assert.match(worker, /assetUrl\.pathname === "\/ai-learning-tools"/);
  assert.match(worker, /assetUrl\.pathname = "\/ai-learning-tools\.html"/);
});

test("PDF thumbnail drawer controls remain above the document page layers", async () => {
  const css = await read("assets/phase4-pdf-reader-inline-1.css");
  assert.match(css, /\.reader-drawer\{position:fixed;z-index:1200;isolation:isolate/);
  assert.match(css, /\.drawer-tabs\{position:relative;z-index:3/);
  assert.match(css, /\.drawer-content\{position:relative;z-index:2/);
  assert.match(css, /\.thumb-item canvas\{pointer-events:none/);
});


test("Cloudflare post-deploy verification checks both AI Learning Tools URLs", async () => {
  const workflow = await read(".github/workflows/deploy-cloudflare.yml");
  assert.ok(workflow.includes('for path in ["/ai-learning-tools.html", "/ai-learning-tools"]'));
  assert.ok(workflow.includes("AI_LEARNING_TOOLS"));
  assert.ok(workflow.includes("Explore your AI tools"));
});
