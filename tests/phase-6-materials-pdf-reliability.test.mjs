import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readFile } from "node:fs/promises";

const root = new URL("../", import.meta.url);
const read = path => readFile(new URL(path, root), "utf8");

test("PDF Reader inline module parses after the KaTeX delimiter repair", async () => {
  const html = await read("pdf-reader.html");
  const match = html.match(/<script\b([^>]*)type=["']module["']([^>]*)>([\s\S]*?)<\/script>/i);
  assert.ok(match, "PDF Reader module script must exist");
  const checked = spawnSync(process.execPath, ["--check", "--input-type=module"], {
    input: match[3], encoding: "utf8", maxBuffer: 8 * 1024 * 1024
  });
  assert.equal(checked.status, 0, checked.stderr || checked.stdout || "PDF Reader module syntax failed");
  assert.doesNotMatch(match[3], /<script\s+src=["']prime-motion\.js/);
  assert.ok(match[3].includes("left: '\\\\(', right: '\\\\)', display: false"));
});

test("PDF Reader keeps document questions separate from worked solutions in PRIME AI Tutor", async () => {
  const html = await read("pdf-reader.html");
  const explain = await read("src/handlers/explain.mjs");
  const tutorChat = await read("ai-assistant-chat.js");
  const tools = await read("src/handlers/study-tools.mjs");
  assert.match(html, /id="exQuestion"/);
  assert.doesNotMatch(html, /id="exSolveQuestion"/);
  assert.match(html, /runExplain\('question', question\)/);
  assert.match(html, /id="exTutorSolve"/);
  assert.match(html, /async function openTutorForQuestion/);
  assert.match(html, /prime_pdf_tutor_handoff_v1/);
  assert.match(html, /ai-tutor\.html\?from=pdf-reader/);
  assert.match(tutorChat, /submit\(contextPrompt, \{ documentContext: true/);
  assert.match(explain, /"question"/);
  assert.match(explain, /CURRENT STUDENT QUESTION/);
  assert.match(explain, /PRIME AI Tutor shortcut is optional/);
  assert.match(html, /id="exPdfSummary"/);
  assert.match(html, /id="exPdfFlashcards"/);
  assert.match(html, /fetch\('\/api\/study-tools'/);
  assert.match(html, /action, material_id: String\(materialAtStart\.id\)/);
  assert.match(tools, /if \(action === "summary"\)/);
  assert.match(tools, /Make 15 flashcards from the attached PDF\/material/);
  assert.match(html, /Array\.isArray\(data\.cards\) \? data\.cards/);
  assert.match(html, /ex-pdf-flashcard/);
});
test("PDF page context preserves visual text rows for clearer AI explanations", async () => {
  const html = await read("pdf-reader.html");
  assert.match(html, /const textRows = new Map\(\)/);
  assert.match(html, /sort\(\(a, b\) => b\[0\] - a\[0\]\)/);
  assert.match(html, /join\('\\n'\)/);
  assert.match(html, /if \(text.length >= 60\) return \{ text: text.slice\(0, 12000\) \}/);
});

test("Materials catalogue reads authenticated Turso R2 records and provides a retry state", async () => {
  const learn = await read("learn.js");
  const materials = await read("materials.html");
  const handler = await read("src/handlers/materials-catalog.mjs");
  assert.ok(learn.includes("fetch('/api/materials'"));
  assert.ok(learn.includes("materialsCatalogRequests.has(ownerId)"));
  assert.ok(learn.includes("expiresAt:Date.now()+45000"));
  assert.match(learn, /Could not load this course’s PDFs/);
  assert.match(learn, /retry\.addEventListener\('click',\(\)=>loadCoursePdfMaterials\(\)\)/);
  assert.match(learn, /Could not load this course’s PDFs/);
  assert.match(handler, /bucket\.list\(\{prefix:"course-materials\/",limit:1000/);
  assert.match(handler, /TURSO_DATABASE_URL/);
  assert.match(handler, /FROM course_materials m LEFT JOIN courses c/);
  assert.match(materials, /learn\.js\?v=20270102-level-course-pdf-groups-v10/);
});


test("PDF reader cancels stale AI work and keeps PDF study tool requests abortable", async () => {
  const html = await read("pdf-reader.html");
  assert.match(html, /activeStudyToolController/);
  assert.match(html, /activeStudyToolController\.abort\(\)/);
  assert.match(html, /signal: controller\.signal/);
  assert.match(html, /abortActiveExplain\(\);[\s\S]*?exReq\+\+/);
  assert.match(html, /if \(myReq !== exReq \|\| material !== materialAtStart\) return/);
});

test("PDF reader renders the first canvas before optional text-layer work and restores remote progress in background", async () => {
  const html = await read("pdf-reader.html");
  assert.match(html, /Paint the page as soon as its canvas is ready/);
  assert.match(html, /fetchRemoteReadingProgress\(\)\.then\(remote =>/);
  assert.doesNotMatch(html, /const remote = await fetchRemoteReadingProgress\(\)/);
});
test("PDF explanation options have a larger independently scrollable touch area", async () => {
  const css = await read("assets/phase4-pdf-reader-inline-1.css");
  assert.match(css, /max-height:min\(56dvh,480px\)!important;overflow-y:auto!important/);
  assert.match(css, /-webkit-overflow-scrolling:touch!important/);
});
test("PDF Practice uses the main CBT question primitives and a working question navigator", async () => {
  const html = await read("pdf-reader.html");
  const css = await read("assets/phase4-pdf-reader-inline-1.css");
  for (const token of ['class="qm"', 'class="qc"', 'class="qt"', 'class="opts"', "className='opt'", 'pdfPracticeNavigator', 'pdfPracticeFlag']) assert.ok(html.includes(token), "Missing CBT structure: "+token);
  assert.match(css, /\.pdf-practice-question-card \.opt\.sel/);
  assert.match(html, /pdfPractice\.flags=new Set\(\)/);
});
test("PDF study tools read signed course PDFs from the Cloudflare R2 binding and retry transient gateway errors", async () => {
  const handler = await read("src/handlers/study-tools.mjs");
  assert.match(handler, /export async function readMaterialBytes\(mat, env\)/);
  assert.match(handler, /env\.PDF_BUCKET\.get\(key\)/);
  assert.match(handler, /HMAC/);
  assert.match(handler, /\[522, 520, 521, 524, 502, 503, 504\]/);
  assert.match(handler, /const materialFile = await readMaterialBytes\(mat, env\)/);
});
