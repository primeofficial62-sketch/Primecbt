import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const root = new URL("../", import.meta.url);
const read = (path) => readFile(new URL(path, root), "utf8");

test("Add Material lets admins explicitly classify documents or keep automatic detection", async () => {
  const page = await read("admin/admin.html");
  assert.match(page, /key: 'category', label: 'Document Type', type: 'select'/);
  for (const label of ["Auto-detect from document", "Course Outline", "Study Material", "Past questions"]) {
    assert.ok(page.includes(label), "missing material type option: " + label);
  }
  assert.match(page, /if \(sec\.id === 'materials' && data\.course\) data\.course_id = data\.course/);
});

test("material intelligence honours an explicit type and otherwise detects from document content", async () => {
  const admin = await read("api/admin.js");
  assert.match(admin, /function detectMaterialCategory\(mat, documentText\)/);
  assert.match(admin, /if \(isPastQuestionCategory\(declared\)\) return 'Past questions'/);
  assert.match(admin, /if \(\/course outlines\?\|syllabus\|course content outline\/\.test\(declared\)\) return 'Course Outline'/);
  assert.match(admin, /if \(!hasStudyContext && pastSignal\.test\(title\)\) return 'Past questions'/);
  assert.match(admin, /const category = detectMaterialCategory\(mat, documentText\)/);
});

test("course outlines and study PDFs enqueue question banks while past questions queue direct CBT imports", async () => {
  const admin = await read("api/admin.js");
  assert.match(admin, /const PDF_BANK_TARGET = 100/);
  assert.match(admin, /if \(category !== 'Past questions' && !containsPastQuestionContent\) \{[\s\S]*?enqueueAutomaticPdfQuestionBank/);
  assert.match(admin, /if \(category === 'Past questions'\) \{[\s\S]*?enqueuePastQuestionImportJob\(mat,course\)[\s\S]*?return;/);
  assert.match(admin, /async function processPastQuestionImportJobs\(limit\)/);
  assert.match(admin, /source_material_id:materialId,source_quote:quote/);
  assert.match(admin, /ai_generated:false,is_active:true/);
  assert.match(admin, /await extractMaterialTopicCandidates\(courseText\)/);
  assert.match(admin, /await cacheMaterialCourseText\(mat,courseText,candidates\)/);
});

test("automatic PDF question banks are source-verified and only marked ready at exactly 100", async () => {
  const admin = await read("api/admin.js");
  assert.match(admin, /normalizedSource\.includes\(quoteKey\)/);
  assert.match(admin, /question_hash:hash/);
  assert.match(admin, /const ready = actualCount === PDF_BANK_TARGET/);
  assert.match(admin, /status:ready\?'ready':'pending'/);
});
