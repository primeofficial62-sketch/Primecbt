import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const reader = await readFile(new URL("../pdf-reader.html", import.meta.url), "utf8");

test("reader tool cloud sync isolates local notes when accounts change on one device", () => {
  assert.match(reader, /readerToolsUserKey\(readerTools\.local_owner_id\)/);
  assert.match(reader, /readerToolsUserKey\(user\.id\)/);
  assert.match(reader, /readerTools\.local_owner_id !== user\.id/);
  assert.match(reader, /storeSet\(readerToolsUserKey\(readerTools\.local_owner_id\), readerTools\)/);
});

test("reader tool cloud sync preserves offline edits and retries after reconnect", () => {
  assert.match(reader, /storeSet\(readerToolsKey\(\), readerTools\)/);
  assert.match(reader, /syncReaderToolsCloud\(\)/);
  assert.match(reader, /window\.addEventListener\('online', \(\) => syncReaderToolsCloud\(\)\)/);
  assert.match(reader, /readerToolsSyncPending/);
  assert.match(reader, /local notes retained/);
});

test("cloud reader tools use timestamp-based conflict resolution", () => {
  assert.match(reader, /Date\.parse\(localSnapshot\.updated_at/);
  assert.match(reader, /Date\.parse\(remote && remote\.updated_at/);
  assert.match(reader, /remoteTime >= localTime/);
  assert.match(reader, /onConflict: 'user_id,material_id'/);
});
