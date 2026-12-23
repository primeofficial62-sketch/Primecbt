import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const reader = await readFile(new URL("../pdf-reader.html", import.meta.url), "utf8");

test("PDF reader selects cached account study tools without delaying offline document rendering", () => {
  assert.match(reader, /function cachedReaderToolsUserId\(\)/);
  assert.match(reader, /sb-ibuqvaqlkpcqqreybiec-auth-token/);
  assert.match(reader, /function loadReaderTools\(\)/);
  assert.match(reader, /const userId = cachedReaderToolsUserId\(\)/);
  assert.match(reader, /loadReaderTools\(\);\s*hideState\(\)/);
  assert.doesNotMatch(reader, /await loadReaderTools\(\)/);
});

test("account changes switch local study-tool storage immediately", () => {
  assert.match(reader, /function selectReaderToolsOwner\(userId\)/);
  assert.match(reader, /storeSet\(readerToolsUserKey\(readerTools\.local_owner_id\), readerTools\)/);
  assert.match(reader, /readerTools = normalizeReaderTools\(storeGet\(readerToolsUserKey\(userId\)/);
  assert.match(reader, /selectReaderToolsOwner\(session\.user\.id\)/);
});

test("signing back into an account restores its previously saved reader tools", () => {
  const start = reader.indexOf("function selectReaderToolsOwner(userId)");
  const end = reader.indexOf("function cachedReaderToolsUserId()", start);
  const owner = reader.slice(start, end);
  assert.match(owner, /storeGet\(readerToolsUserKey\(userId\)/);
  assert.match(owner, /hasReaderToolContent\(accountSnapshot\) \|\| accountSnapshot\.updated_at/);
  assert.match(owner, /:\s*accountSnapshot/);
  assert.match(owner, /storeSet\(readerToolsUserKey\(userId\), readerTools\)/);
});

test("PDF reader refreshes bookmarks, notes and highlights across active devices", () => {
  assert.match(reader, /function refreshReaderToolsOnReturn\(\)/);
  assert.match(reader, /window\.addEventListener\('focus', refreshReaderToolsOnReturn\)/);
  assert.match(reader, /window\.addEventListener\('pageshow', refreshReaderToolsOnReturn\)/);
  assert.match(reader, /document\.addEventListener\('visibilitychange', refreshReaderToolsOnReturn\)/);
  assert.match(reader, /window\.setInterval\(\(\) => \{[\s\S]*?document\.visibilityState === 'visible'[\s\S]*?syncReaderToolsCloud\(\)[\s\S]*?\}, 30000\)/);
  assert.match(reader, /\.from\('material_reader_tools'\)[\s\S]*?\.select\('bookmarks,notes,highlights,updated_at'\)/);
});
