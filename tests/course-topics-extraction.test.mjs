import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const root = new URL("../", import.meta.url);
const read = (path) => readFile(new URL(path, root), "utf8");

test("Legacy course topics extraction has a 45-second timeout and bounded page scan", async () => {
  const page = await read("course-topics.html");
  assert.match(page, /PDF topic extraction timed out after 45 seconds/);
  assert.match(page, /Math\.min\(pdf\.numPages, 60\)/);
  assert.match(page, /Promise\.race\(\[work, timeout\]\)/);
});

test("Legacy course topics processes missing R2 PDFs with two bounded workers", async () => {
  const page = await read("course-topics.html");
  assert.match(page, /await Promise\.all\(\[worker\(\), worker\(\)\]\)/);
  assert.match(page, /like\(\s*'file_url'\s*,\s*'%\/api\/material-pdf\/%'\s*\)/);
  assert.match(page, /MAX_ATTEMPTS/);
});
