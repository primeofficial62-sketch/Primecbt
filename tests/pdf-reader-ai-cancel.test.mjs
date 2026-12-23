import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const root = new URL("../", import.meta.url);
const read = (path) => readFile(new URL(path, root), "utf8");

test("PDF reader aborts active AI requests when the explanation is closed", async () => {
  const reader = await read("pdf-reader.html");
  assert.match(reader, /let explainBusy = false,[^;]*activeExplainController = null/);
  assert.match(reader, /function abortActiveExplain\(\)/);
  assert.match(reader, /function closeExplain\(\)\s*\{\s*abortActiveExplain\(\);/);
  assert.match(reader, /parentSignal\.addEventListener\('abort', abortFromParent/);
});

test("PDF reader passes cancellation signals to short and streamed AI explanation requests", async () => {
  const reader = await read("pdf-reader.html");
  assert.match(reader, /postJson\(url, tok, payload, ms, extraHeaders, parentSignal\)/);
  assert.match(reader, /streamDetails\(tok, payload, onPartial, parentSignal\)/);
  assert.match(reader, /60000, null, controller\.signal/);
  assert.match(reader, /controller\.signal\);/);
});
