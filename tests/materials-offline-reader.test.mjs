import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const root = new URL("../", import.meta.url);
const read = (path) => readFile(new URL(path, root), "utf8");

test("Offline downloads reopen inside the PRIME PDF reader", async () => {
  const downloads = await read("downloads.html");
  const reader = await read("pdf-reader.html");
  assert.match(downloads, /pdf-reader\.html\?id=.*offline=1/);
  assert.match(reader, /offlineRequested\s*=\s*params\.get\('offline'\)\s*===\s*'1'/);
  assert.match(reader, /This PDF is not saved offline on this device/);
  assert.match(reader, /material\.file_url === 'offline\.pdf'/);
});

test("PDF topic extraction has a timeout and bounded two-worker processing", async () => {
  const learn = await read("learn.js");
  assert.match(learn, /PDF topic extraction timed out after 45 seconds/);
  assert.match(learn, /Promise\.all\(\[extractWorker\(\),extractWorker\(\)\]\)/);
  assert.match(learn, /pdfExtractionRun/);
    assert.ok(learn.includes('String(selectedCourse?.id)!==courseId'));
});

test("Leaving a course cancels its pending PDF topic extraction run", async () => {
  const learn = await read("learn.js");
  assert.match(learn, /function openLevel\(n\)\{pdfExtractionRun\+\+/);
  assert.match(learn, /learnBackCourses'\)\.onclick=\(\)=>\{pdfExtractionRun\+\+/);
});
