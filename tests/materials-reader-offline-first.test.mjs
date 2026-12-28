import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const reader = await readFile(new URL("../pdf-reader.html", import.meta.url), "utf8");

test("offline PDF reader loads local bookmarks and highlights before starting cloud sync", () => {
  const start = reader.indexOf("function loadReaderTools()");
  const end = reader.indexOf("function saveReaderTools()", start);
  const loader = reader.slice(start, end);
  assert.ok(start >= 0 && end > start);
  assert.match(loader, /storeGet\(readerToolsKey\(\)/);
  assert.match(loader, /cachedReaderToolsUserId\(\)/);
  assert.match(loader, /updateReaderToolButtons\(\); applyPageMarks\(\)/);
  assert.match(loader, /syncReaderToolsCloud\(\)/);
  assert.doesNotMatch(loader, /await|fetch\(/);
});

test("cloud sync is best-effort and never replaces local-first reader storage", () => {
  const start = reader.indexOf("async function syncReaderToolsCloud()");
  const end = reader.indexOf("window.addEventListener('online'", start);
  const sync = reader.slice(start, end);
  assert.match(sync, /from\('material_reader_tools'\)/);
  assert.match(sync, /local notes retained/);
  assert.match(sync, /readerToolsSyncPending/);
  assert.match(reader, /storeSet\(readerToolsKey\(\), readerTools\)/);
});
