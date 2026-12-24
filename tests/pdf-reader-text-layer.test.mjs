import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const root = new URL("../", import.meta.url);
const read = async (path) => {
  const source = await readFile(new URL(path, root), "utf8");
  return path === "pdf-reader.html"
    ? source + "\\n" + await readFile(new URL("assets/phase4-pdf-reader-inline-1.css", root), "utf8")
    : source;
};

test("PDF reader renders selectable text over each visible canvas page", async () => {
  const reader = await read("pdf-reader.html");
  assert.match(reader, /pdf_viewer\.min\.css/);
  assert.match(reader, /pdfjsLib\.renderTextLayer\(\{ textContentSource: textContent, container: textLayerDiv, viewport: textViewport \}\)/);
  assert.match(reader, /user-select:text/);
  assert.match(reader, /textLayerDiv\.childElementCount/);
});

test("PDF reader releases text layers when pages are recycled or zoomed", async () => {
  const reader = await read("pdf-reader.html");
  assert.match(reader, /releasePageRender\(\+e\.target\.dataset\.page\)/);
  assert.match(reader, /const textLayer = el\.querySelector\('\.textLayer'\);\s*if \(textLayer\) textLayer\.remove\(\);/);
  assert.match(reader, /slot\.tt\.cancel\(\)/);
  assert.ok(reader.includes('if (page) page.cleanup();'));
});
