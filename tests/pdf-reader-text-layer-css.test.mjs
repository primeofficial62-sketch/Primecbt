import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const root = new URL("../", import.meta.url);
const read = (path) => readFile(new URL(path, root), "utf8");

test("PDF reader keeps selectable text layer positioning when external viewer CSS is unavailable", async () => {
  const reader = await read("pdf-reader.html");
  assert.match(reader, /\.page \.textLayer span,\.page \.textLayer br \{ color:transparent;cursor:text;position:absolute;white-space:pre;transform-origin:0 0; \}/);
  assert.match(reader, /\.page \.textLayer \.markedContent \{ top:0;height:0; \}/);
});
