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

test("PDF reader keeps selectable text layer positioning when external viewer CSS is unavailable", async () => {
  const reader = await read("pdf-reader.html");
  assert.match(reader, /\.page \.textLayer span,\.page \.textLayer br \{ color:transparent;cursor:text;position:absolute;white-space:pre;transform-origin:0 0; \}/);
  assert.match(reader, /\.page \.textLayer \.markedContent \{ top:0;height:0; \}/);
});
