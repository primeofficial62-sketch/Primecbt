import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const readerHtml = await readFile(new URL("../pdf-reader.html", import.meta.url), "utf8");
const readerCss = await readFile(new URL("../assets/phase4-pdf-reader-inline-1.css", import.meta.url), "utf8");
const reader = readerHtml + "\\n" + readerCss;

test("voice reading supports PDF and Office fallback page counts", () => {
  assert.match(reader, /function voicePageCount\(\)[\s\S]*?pdfDoc \? pdfDoc\.numPages : \(officeSlides && officeSlides\.length\)/);
  assert.match(reader, /if\(officeMode && officePromise\) await officePromise/);
  assert.match(reader, /voicePageCount\(\)/);
});

test("voice reading splits long pages into consecutive chunks without truncating source text", () => {
  assert.match(reader, /function splitVoiceText\(value, maxLength = 3600\)/);
  assert.match(reader, /chunks\.push\(remaining\.slice\(0, cut\)\.trim\(\)\)/);
  assert.match(reader, /chunkIndex\+\+;\s*speakNextChunk\(\)/);
  assert.doesNotMatch(reader, /text\.slice\(0,24000\)/);
});

test("voice controls apply voice, speed and tone changes and stop when the document changes", () => {
  assert.match(reader, /restartVoiceForSetting\('Speed updated\.'\)/);
  assert.match(reader, /restartVoiceForSetting\('Voice tone updated\.'\)/);
  assert.match(reader, /restartVoiceForSetting\('Voice updated\.'\)/);
  assert.match(reader, /function resetViewer\(\)\s*\{\s*stopVoice\(''\)/);
  assert.match(reader, /closeBtn'\)\.addEventListener\('click', \(\) => \{\s*stopVoice\(''\)/);
  assert.match(reader, /window\.speechSynthesis\.pause\(\)/);
  assert.match(reader, /window\.speechSynthesis\.resume\(\)/);
});

test("bookmarks, notes and highlights persist locally and sync account-scoped across devices", () => {
  assert.match(reader, /primecbt_reader_tools_v1_/);
  assert.match(reader, /function saveReaderTools\(\)/);
  assert.match(reader, /function readerToolsUserKey|readerToolsUserKey = userId/);
  assert.match(reader, /async function syncReaderToolsCloud\(\)/);
  assert.match(reader, /from\('material_reader_tools'\)/);
  assert.match(reader, /onConflict: 'user_id,material_id'/);
  assert.match(reader, /readerTools\.local_owner_id/);
  assert.match(reader, /window\.addEventListener\('online'/);
  assert.match(reader, /function toggleBookmark\(\)/);
  assert.match(reader, /function toggleHighlight\(\)/);
  assert.match(reader, /function saveNote\(\)/);
});

test("page navigation, zoom and reading progress remain wired", () => {
  assert.match(reader, /function goToPage\(n, smooth = true\)/);
  assert.match(reader, /function setZoom\(z\)/);
  assert.match(reader, /MIN_ZOOM = 0\.5, MAX_ZOOM = 3/);
  assert.match(reader, /function queueProgressSync\(immediate\)/);
  assert.match(reader, /material_reading_progress/);
});


test("scanned PDF pages can be OCRed on demand and reused by search, copy and voice reading", () => {
  assert.match(reader, /function ocrCacheKey\(n\)/);
  assert.match(reader, /async function ocrCurrentPage\(button\)/);
  assert.match(reader, /action:'extract_visual'/);
  assert.match(reader, /postJson\('\/api\/ai-intelligence'/);
  assert.match(reader, /storeSet\(ocrCacheKey\(pageNo\),recognised\)/);
  assert.match(reader, /return nativeText\|\|getCachedOcrText\(n\)/);
  assert.match(reader, /textContent='OCR page'/);
  assert.match(reader, /ocrButton\.addEventListener\('click',\(\)=>ocrCurrentPage\(ocrButton\)\)/);
});

test("OCR is user-triggered, bounded for mobile memory and does not OCR whole documents automatically", () => {
  assert.match(reader, /Math\.min\(1\.8,1800\/Math\.max\(base\.width,base\.height\),Math\.sqrt\(4190000\/\(base\.width\*base\.height\)\)\)/);
  assert.match(reader, /canvas\.width\*canvas\.height>4200000/);
  assert.match(reader, /dataUrl\.length>10800000/);
  assert.match(reader, /canvas\.width=0;canvas\.height=0/);
  assert.match(reader, /function ocrDocumentFingerprint\(\)/);
  assert.match(reader, /primecbt_reader_ocr_v2_/);
  assert.match(reader, /ocrTextMemory\.set\(cacheKey,recognised\)/);
  assert.match(reader, /device storage is full/);
  assert.doesNotMatch(reader, /for\(let\s+pageNo=1;pageNo<=totalPages;pageNo\+\+\)\s*\{[^}]*ocrCurrentPage/);
});

test("PDF Reader search and OCR controls wrap cleanly on narrow phones and disclose AI processing", () => {
  assert.match(reader, /@media\(max-width:400px\)\{\.reader-search-panel\{flex-wrap:wrap\}/);
  assert.match(reader, /\.reader-search-panel input\{flex:1 0 100%;width:100%\}/);
  assert.match(reader, /\.reader-search-panel button\{flex:1;min-width:0/);
  assert.match(reader, /The selected page image is processed by PRIME AI/);
});

test("PDF reader restores the in-reader practice flow from the exact PDF's pre-generated 100-question bank", () => {
  assert.match(reader, /id="pdfPracticeFab"/);
  assert.match(reader, /id="pdfPracticeOverlay"/);
  assert.match(reader, /id="pdfPracticeSetup"/);
  assert.match(reader, /id="pdfPracticeExam"/);
  assert.match(reader, /id="pdfPracticeResults"/);
  assert.match(reader, /id="pdfPracticeCorrections"/);
  assert.match(reader, /from\('pdf_question_banks'\)[\s\S]*?eq\('material_id',String\(material\.id\)\)/);
  assert.match(reader, /from\('pdf_questions'\)[\s\S]*?eq\('bank_id',bank\.id\)/);
  assert.match(reader, /Number\(bank\.generated_count\)!==100/);
  assert.match(reader, /valid\.length!==100/);
  assert.match(reader, /pdfPracticeHistoryKey/);
  assert.match(reader, /pdfPracticeShuffle\(candidates\)/);
  assert.doesNotMatch(reader, /action:\s*['"]pdf_practice['"]/);
  assert.match(reader, /Start practice/);
});


test("PDF practice button remains visible for parsed PDFs served from extensionless or signed R2 URLs", () => {
  assert.ok(reader.includes("const practiceFileType = String(material && (material.file_type || material.mime_type)"));
  assert.ok(reader.includes("const practiceUrlPath = String(material && material.file_url || '').split(/[?#]/)[0].toLowerCase()"));
  assert.ok(reader.includes("const knownNonPdf ="));
  assert.ok(reader.includes("const practiceReady = !!pdfDoc && totalPages > 0 && !!material && !!material.id &&"));
  assert.ok(reader.includes("!knownNonPdf"));
  assert.ok(reader.includes("<span>Practice PDF</span>"));
});


test("PDF Practice question navigator can be hidden and restored accessibly", () => {
  assert.match(readerHtml, /id="pdfPracticeNavigatorToggle" aria-expanded="true" aria-controls="pdfPracticeNavigator">Hide navigator/);
  assert.ok(readerHtml.includes("$('pdfPracticeNavigatorToggle').addEventListener('click'"));
  assert.ok(readerHtml.includes('grid.hidden=!willShow'));
  assert.ok(readerHtml.includes("setAttribute('aria-expanded',String(willShow))"));
  assert.match(readerCss, /\.pdf-practice-nav-grid\[hidden\]\{display:none!important\}/);
});

test("PDF Practice answer options use deep navy by default and mint when selected", () => {
  assert.match(readerCss, /\.pdf-practice-question-card \.opt\{background:#10192B!important/);
  assert.match(readerCss, /\.pdf-practice-question-card \.opt\.sel\{background:#31D3A2!important/);
  assert.match(readerCss, /\.pdf-practice-question-card \.opt\.sel \.l\{background:#06271F!important/);
});
