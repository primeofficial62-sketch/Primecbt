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

test("PDF reader metadata cache helpers are defined for online and offline open paths", async () => {
  const reader = await read("pdf-reader.html");
  assert.ok(reader.includes('function readCached()'));
  assert.ok(reader.includes('function cacheRow(row)'));
  assert.ok(reader.includes('const row = storeGet(key, null)'));
  assert.ok(reader.includes('storeSet(key, row)'));
});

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

test("PDF reader keyboard shortcuts do not intercept typing in editable controls", async () => {
  const reader = await read("pdf-reader.html");
  assert.match(reader, /target\.isContentEditable/);
  assert.match(reader, /target\.closest\?\.\('input, textarea, select, \[contenteditable="true"\], \[role="textbox"\]'\)/);
  assert.match(reader, /e\.altKey \|\| e\.ctrlKey \|\| e\.metaKey/);
});

test("PDF reading progress is checkpointed locally and retried after an in-flight sync", async () => {
  const reader = await read("pdf-reader.html");
  assert.match(reader, /progressSyncPending = false/);
  assert.match(reader, /if \(progressSyncBusy\) \{ progressSyncPending = true; return; \}/);
  assert.match(reader, /storeSet\(progressKey\(id\), safePage\)/);
  assert.match(reader, /storeReadingProgressCheckpoint\(materialId, page, checkpointAt\)/);
  assert.match(reader, /if \(progressSyncPending\)[\s\S]*?queueProgressSync\(true\)/);
  assert.match(reader, /window\.addEventListener\('pagehide'/);
  assert.match(reader, /document\.addEventListener\('visibilitychange', \(\) =>/);
});

test("Offline downloads require the central Premium entitlement before saving a new copy", async () => {
  const details = await read("material-details.html");
  const reader = await read("pdf-reader.html");
  assert.match(details, /prime_premium_feature_allowed/);
  assert.match(details, /premiumFeatureEnabled\('offline_study_downloads'\)/);
  assert.match(reader, /premiumFeatureEnabled\('offline_study_downloads'\)/);
});

test("Cross-device reading progress is gated by Premium while local checkpoints remain available", async () => {
  const reader = await read("pdf-reader.html");
  assert.match(reader, /premiumFeatureEnabled\('reading_progress_tracker'\)/);
  assert.match(reader, /storeSet\(progressKey\(id\), safePage\)/);
  assert.match(reader, /storeReadingProgressCheckpoint\(materialId, page, checkpointAt\)/);
  assert.match(reader, /local progress retained/);
});

test("PDF reader isolates private bookmarks, notes and highlights when an account signs out", async () => {
  const reader = await read("pdf-reader.html");
  assert.match(reader, /function clearReaderToolsOwner\(\)/);
  assert.match(reader, /storeSet\(readerToolsUserKey\(readerTools\.local_owner_id\), readerTools\)/);
  assert.match(reader, /else if \(readerTools\.local_owner_id\) clearReaderToolsOwner\(\)/);
  assert.match(reader, /Never leave the previous account's private notes visible after sign-out/);
  assert.match(reader, /clearReaderToolsOwner\(\);[\s\S]*?\}\);/);
  assert.match(reader, /window\.addEventListener\('online', \(\) => syncReaderToolsCloud\(\)\)/);
});

test("PDF search and OCR normalise whitespace in extracted text", async () => {
  const reader = await read("pdf-reader.html");
  const badPattern = "replace(/" + "\\\\s+" + "/g";
  const goodPattern = "replace(/" + "\\s+" + "/g";
  assert.equal(reader.includes(badPattern), false, "PDF text extraction must not use a literal backslash-s pattern");
  assert.ok(reader.includes(goodPattern), "PDF text extraction must collapse whitespace");
  const readableStart = reader.indexOf("async function getReadablePageText(n)");
  const readableEnd = reader.indexOf("async function ocrCurrentPage(button)", readableStart);
  assert.ok(readableStart >= 0 && readableEnd > readableStart, "readable text helper should remain present");
  const ocrStart = reader.indexOf("async function ocrCurrentPage(button)");
  const ocrEnd = reader.indexOf("function stopVoice(message)", ocrStart);
  const ocr = reader.slice(ocrStart, ocrEnd);
  assert.ok(ocr.includes(goodPattern), "recognised OCR text must collapse whitespace");
  assert.match(reader, /\.page \.textLayer\s*\{[^}]*user-select:text/s, "PDF text layer must remain selectable");
  assert.match(reader, /pdfjsLib\.renderTextLayer\(/, "PDF.js text layer must be rendered over the page canvas");
  assert.match(ocr, /action:'extract_visual'/, "scanned-page OCR must use the configured visual extraction endpoint");
  assert.match(ocr, /storeSet\(ocrCacheKey\(pageNo\),recognised\)/, "OCR output must be cached for later search and copy");
  assert.match(ocr, /canvas\.width\*canvas\.height>4200000/, "OCR must cap page image size on mobile devices");
});
