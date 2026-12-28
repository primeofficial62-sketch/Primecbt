import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const root = new URL("../", import.meta.url);
const read = (path) => readFile(new URL(path, root), "utf8");

test("Material details routes saved-only copies to the offline PRIME reader", async () => {
  const page = await read("material-details.html");
  assert.match(page, /function renderReadAction\(\)/);
  assert.match(page, /offlineOnly \? '&offline=1'/);
  assert.match(page, /readBtn/);
  assert.match(page, /isR2File/);
});

test("Material details disables file actions when neither an R2 URL nor offline copy exists", async () => {
  const page = await read("material-details.html");
  assert.match(page, /aria-disabled/);
  assert.match(page, /This material file is not available yet/);
  assert.match(page, /btn\.disabled = downloading \|\| \(!downloaded && !hasRemoteFile\)/);
  assert.match(page, /btn-primary\.is-disabled/);
});
