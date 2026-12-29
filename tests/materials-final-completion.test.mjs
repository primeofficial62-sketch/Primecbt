import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const root = new URL("../", import.meta.url);
const read = (path) => readFile(new URL(path, root), "utf8");

test("Materials course selection handles saved courses and safe full-catalogue fallback", async () => {
  const learn = await read("learn.js");
  assert.match(learn, /async function loadStudentCourseScope\(\)/);
  assert.match(learn, /from\('student_department_courses'\)/);
  assert.match(learn, /from\('department_courses'\)/);
  assert.match(learn, /savedForLevel/);
  assert.match(learn, /otherForLevel/);
  assert.match(learn, /courseScope='all'/);
  assert.match(learn, /Course selection is optional: a failed lookup must never hide the catalogue/);
});

test("Materials navigation restores the correct level, course, topic and reader route", async () => {
  const learn = await read("learn.js");
  const materials = await read("materials.html");
  assert.match(learn, /function restoreLearnRoute\(route\)/);
  assert.match(learn, /window\.addEventListener\('popstate'/);
  assert.match(learn, /history\.pushState/);
  assert.match(learn, /historyMode:'none'/);
  assert.match(materials, /learn\.js\?v=20261229-complete-course-catalog-v1/);
  assert.match(materials, /<script src="learn\.js\?v=20261229-complete-course-catalog-v1" defer><\/script>/);
  assert.doesNotMatch(materials, /<!-- PDF\.js is loaded on demand by learn\.js/);
});

test("Offline downloads persist PDF blobs and the reader opens the saved bytes without network", async () => {
  const reader = await read("pdf-reader.html");
  const offlineHelper = await read("assets/pdf-offline-downloads.js");
  const downloads = await read("downloads.html");
  assert.match(reader, /pdf-offline-downloads\.js/);
  assert.match(offlineHelper, /DB_NAME\s*=\s*'prime-cbt-offline'/);
  assert.match(offlineHelper, /STORE\s*=\s*'pdfs'/);
  assert.match(offlineHelper, /window\.PrimeDownloads\s*=\s*\{[^}]*get:/);
  assert.match(reader, /if \(offlineRequested && matId\)/);
  assert.match(reader, /PrimeDownloads\.get\(String\(matId\)\)/);
  assert.match(reader, /file_url:\s*'offline\.pdf'/);
  assert.match(reader, /source\s*=\s*\{\s*data:\s*new Uint8Array\(await saved\.blob\.arrayBuffer\(\)\)\s*\}/);
  assert.match(downloads, /async function openPdf\(id\)/);
  assert.match(downloads, /pdf-reader\.html\?id=.*offline=1/);
});

test("Scanned-PDF OCR has bounded rendering, authenticated extraction and persistent cache fallback", async () => {
  const reader = await read("pdf-reader.html");
  assert.match(reader, /async function ocrCurrentPage\(button\)/);
  assert.match(reader, /action:\s*'extract_visual'/);
  assert.match(reader, /async function authToken\(/);
  assert.match(reader, /ocrDocumentFingerprint\(\)/);
  assert.match(reader, /primecbt_reader_ocr_v2_/);
  assert.match(reader, /ocrTextMemory\.set\(cacheKey,recognised\)/);
  assert.match(reader, /storeSet\(ocrCacheKey\(pageNo\),recognised\)/);
  assert.match(reader, /Available until this reader is closed because device storage is full/);
  assert.match(reader, /canvas\.width=0;canvas\.height=0/);
});

test("Bookmarks, notes and highlights are account-scoped and synchronised with cloud recovery", async () => {
  const reader = await read("pdf-reader.html");
  assert.match(reader, /bookmarks:\s*\[\]/);
  assert.match(reader, /notes:\s*\{\}/);
  assert.match(reader, /highlights:\s*\[\]/);
  assert.match(reader, /function saveReaderTools\(\)/);
  assert.match(reader, /async function syncReaderToolsCloud\(\)/);
  assert.match(reader, /selectReaderToolsOwner\(session\.user\.id\)/);
  assert.match(reader, /clearReaderToolsOwner\(\)/);
  assert.match(reader, /refreshReaderToolsOnReturn/);
  assert.match(reader, /visibilitychange/);
});

test("Reading progress keeps the newest local checkpoint and retries cloud synchronisation", async () => {
  const reader = await read("pdf-reader.html");
  assert.match(reader, /storeReadingProgressCheckpoint\(materialId, page, checkpointAt\)/);
  assert.match(reader, /remoteTimestamp >= localTimestamp/);
  assert.match(reader, /remotePage <= totalPages/);
  assert.match(reader, /window\.addEventListener\('online',[\s\S]*?queueProgressSync\(true\)/);
  assert.match(reader, /window\.addEventListener\('pagehide',[\s\S]*?storeReadingProgressCheckpoint/);
  assert.match(reader, /document\.addEventListener\('visibilitychange',[\s\S]*?storeReadingProgressCheckpoint/);
});
