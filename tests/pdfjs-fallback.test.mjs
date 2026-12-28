import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const root = new URL("../", import.meta.url);
const read = (path) => readFile(new URL(path, root), "utf8");

test("PDF reader falls back to a second PDF.js CDN with a bounded wait", async () => {
  const reader = await read("pdf-reader.html");
  assert.match(reader, /async function ensurePdfEngine\(\)/);
  assert.match(reader, /unpkg\.com\/pdfjs-dist@3\.11\.174\/build\/pdf\.min\.js/);
  assert.match(reader, /await ensurePdfEngine\(\);\s*resetViewer\(\)/);
  assert.match(reader, /}, 15000\)/);
});

test("active and legacy course topic extraction retry PDF.js from a fallback CDN", async () => {
  const learn = await read("learn.js");
  const legacy = await read("course-topics.html");
  assert.match(learn, /pdfJsLoadPromise/);
  assert.match(learn, /unpkg\.com\/pdfjs-dist@3\.11\.174\/build\/pdf\.worker\.min\.js/);
  assert.match(legacy, /PDFJS_WORKER_FALLBACK/);
  assert.match(legacy, /PDF reader CDN timed out/);
  assert.match(legacy, /pdfReady = null/);
});


test("active Materials extraction preserves the worker URL paired with the loaded PDF.js CDN", async () => {
  const learn = await read("learn.js");
  assert.match(learn, /await ensurePdfJs\(\); \/\/ Keep the worker URL paired with whichever CDN script loaded successfully\./);
  assert.doesNotMatch(learn, /async function extractMaterialTopics\(url\)\s*\{\s*await ensurePdfJs\(\);pdfjsLib\.GlobalWorkerOptions\.workerSrc=/);
});
