import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const reader = await readFile(new URL("../pdf-reader.html", import.meta.url), "utf8");

test("PDF reader has a bounded rendering fallback when IntersectionObserver is unavailable", () => {
  assert.match(reader, /if \(!\('IntersectionObserver' in window\)\)/);
  assert.match(reader, /fallbackRenderRefresh = \(\) =>/);
  assert.match(reader, /currentPage - 3/);
  assert.match(reader, /currentPage \+ 3/);
  assert.match(reader, /const allocated = new Set\(\[\.\.\.Object\.keys\(rendered\), \.\.\.Object\.keys\(renderTasks\)\]\)/);
  assert.match(reader, /releasePageRender\(n\)/);
});

test("fallback rendering window is refreshed after scroll position updates", () => {
  const handler = reader.slice(reader.indexOf("viewer.addEventListener('scroll'"), reader.indexOf("/* ================= Voice reading", reader.indexOf("viewer.addEventListener('scroll'")));
  assert.match(handler, /const found = pageAtLine\(\)/);
  assert.match(handler, /currentPage = found/);
  assert.match(handler, /if \(fallbackRenderRefresh\) fallbackRenderRefresh\(\)/);
  assert.ok(handler.indexOf("if (fallbackRenderRefresh)") > handler.indexOf("currentPage = found"));
});

test("distant page release cancels work and clears canvas and selectable text memory", () => {
  const start = reader.indexOf("function releasePageRender(n)");
  const end = reader.indexOf("function setupObservers()", start);
  const release = reader.slice(start, end);
  assert.match(release, /cancelRender\(n\)/);
  assert.match(release, /canvas\.width = 0; canvas\.height = 0; canvas\.remove\(\)/);
  assert.match(release, /textLayer\.remove\(\)/);
});

test("PDF reader zoom relayout remains safe without IntersectionObserver", () => {
  const start = reader.indexOf("function relayout()");
  const end = reader.indexOf("/* ================= Navigation", start);
  const relayout = reader.slice(start, end);
  assert.match(relayout, /if \(nearIO\)/);
  assert.match(relayout, /else if \(fallbackRenderRefresh\)/);
  assert.match(relayout, /fallbackRenderRefresh\(\)/);
});
