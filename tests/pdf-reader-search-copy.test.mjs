import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const root = new URL("../", import.meta.url);
const read = (path) => readFile(new URL(path, root), "utf8");

test("PDF reader can search all document pages and jump to matching pages", async () => {
  const reader = await read("pdf-reader.html");
  assert.match(reader, /id="findBtn"/);
  assert.match(reader, /data-drawer-tab="search"/);
  assert.match(reader, /async function runReaderSearch\(value\)/);
  assert.match(reader, /getReadablePageText\(pageNo\)/);
  assert.match(reader, /goToPage\(match\.page\)/);
  assert.match(reader, /readerSearchToken/);
});

test("PDF reader can copy text from the current page with a clipboard fallback", async () => {
  const reader = await read("pdf-reader.html");
  assert.match(reader, /id="copyTextBtn"/);
  assert.match(reader, /async function copyCurrentPageText\(\)/);
  assert.match(reader, /navigator\.clipboard\.writeText\(text\)/);
  assert.match(reader, /document\.execCommand\('copy'\)/);
});
