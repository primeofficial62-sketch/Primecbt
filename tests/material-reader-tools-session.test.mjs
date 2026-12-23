import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const reader = await readFile(new URL("../pdf-reader.html", import.meta.url), "utf8");

test("PDF reader selects the signed-in account's local study tools before displaying them", () => {
  assert.match(reader, /async function loadReaderTools\(\)/);
  assert.match(reader, /const user = await currentProgressUser\(sb\);\s*if \(user\) selectReaderToolsOwner\(user\.id\)/);
  assert.match(reader, /await loadReaderTools\(\);\s*hideState\(\)/);
});

test("account changes switch local study-tool storage immediately", () => {
  assert.match(reader, /function selectReaderToolsOwner\(userId\)/);
  assert.match(reader, /storeSet\(readerToolsUserKey\(readerTools\.local_owner_id\), readerTools\)/);
  assert.match(reader, /readerTools = normalizeReaderTools\(storeGet\(readerToolsUserKey\(userId\)/);
  assert.match(reader, /selectReaderToolsOwner\(session\.user\.id\)/);
});
