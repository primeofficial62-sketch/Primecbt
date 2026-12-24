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

test("PDF Reader exposes page question solving, full-material summaries and flashcards", async () => {
  const html = await read("pdf-reader.html");
  const explain = await read("src/handlers/explain.mjs");
  const tools = await read("src/handlers/study-tools.mjs");
  assert.match(html, /id="exQuestion"/);
  assert.match(html, /id="exSolveQuestion"/);
  assert.match(html, /runExplain\('solve', question\)/);
  assert.match(html, /question: String\(question \|\| ''\)/);
  assert.match(explain, /"solve"\]/);
  assert.match(explain, /STUDENT QUESTION:/);
  assert.match(explain, /Solve the student's exact question step by step/);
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

test("Materials catalogue paginates R2 records and displays a retry state on lookup errors", async () => {
  const learn = await read("learn.js");
  const materials = await read("materials.html");
  assert.match(learn, /const pageSize=500,maxRows=50000,rows=\[\]/);
  assert.match(learn, /\.range\(offset,offset\+pageSize-1\)/);
  assert.match(learn, /materialsCatalogCache=\{userId:ownerId,expiresAt:Date\.now\(\)\+45000,data:rows\}/);
  assert.match(learn, /Could not load this course’s PDFs/);
  assert.match(learn, /retry\.addEventListener\('click',\(\)=>loadCoursePdfMaterials\(\)\)/);
  assert.match(materials, /learn\.js\?v=20261224-phase6-materials-1/);
});

test("PDF reader cancels stale AI work and keeps PDF study tool requests abortable", async () => {
  const html = await read("pdf-reader.html");
  assert.match(html, /activeStudyToolController/);
  assert.match(html, /activeStudyToolController\.abort\(\)/);
  assert.match(html, /signal: controller\.signal/);
  assert.match(html, /abortActiveExplain\(\);[\s\S]*?exReq\+\+/);
  assert.match(html, /if \(myReq !== exReq \|\| material !== materialAtStart\) return/);
});
