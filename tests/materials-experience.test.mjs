import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const root = new URL("../", import.meta.url);
const read = async path => {
  const source = await readFile(new URL(path, root), "utf8");
  const cssPath = path === "materials.html" ? "assets/phase4-materials-inline-1.css" :
    path === "pdf-reader.html" ? "assets/phase4-pdf-reader-inline-1.css" : null;
  return cssPath ? source + "\\n" + await readFile(new URL(cssPath, root), "utf8") : source;
};

test("Materials pages retain PRIME CBT navy and mint branding", async () => {
  for (const path of ["materials.html","pdf-reader.html"]) {
    const source=await read(path);
    for (const color of ["#070D1C","#10192B","#31D3A2"]) assert.ok(source.toLowerCase().includes(color.toLowerCase()),path+" missing "+color);
  }
});

test("PDF reader renders thumbnails lazily and keeps rendering bounded", async () => {
  const reader=await read("pdf-reader.html");
  assert.match(reader,/thumbIO\s*=\s*new IntersectionObserver/);
  assert.match(reader,/rootMargin:\s*'220px 0px'/);
  assert.match(reader,/while\(thumbCache\.size>48\)/);
  assert.match(reader,/const MAX_ACTIVE = 2/);
});

test("Materials cards open the dedicated PDF reader", async () => {
  const learn=await read("learn.js");
  assert.match(learn,/pdf-reader\.html\?id=/);
  assert.match(learn,/Open PDF/);
});

test("Materials page loads the course catalogue across offered levels from D1 and Turso", async () => {
  const learn=await read("learn.js");
  assert.match(learn,/fetch\('\/api\/academic-courses\?scope=materials'/);
  assert.match(learn,/offering_levels/);
  assert.match(learn,/function openLevel/);
  assert.match(learn,/levelCourses=courses\.filter\(c=>courseLevels\(c\)\.includes\(n\)\)/);
  assert.doesNotMatch(learn,/String\(c\.code\|\|c\.title\|\|''\)\.match/);
  assert.match(learn,/courseScope='all'/);
  assert.doesNotMatch(learn,/student_department_courses|department_courses|db\.from\(|db\.rpc\(/);
});

test("Materials page displays R2 PDFs and clearly labels pending academic review", async () => {
  const learn=await read("learn.js");
  const page=await read("materials.html");
  assert.match(learn,/fetch\('\/api\/materials'/);
  assert.match(learn,/review_status:String\(item\.review_status/);
  assert.match(learn,/PDF resource · pending academic review/);
  assert.doesNotMatch(page,/All available course PDFs|learnGeneralPdfMaterials/);
  assert.doesNotMatch(learn,/loadGeneralPdfMaterials|generalPdfMaterials/);
  assert.match(learn,/async function loadCoursePdfMaterials\(\)/);
});

test("PDF headings can populate a local topic list without writing to retired database tables", async () => {
  const learn=await read("learn.js");
  assert.match(learn,/normalizeExtractedMaterialTopics\(await extractMaterialTopics\(material\.file_url\)\)/);
  assert.match(learn,/materialTopics\.set\(String\(material\.id\),found\)/);
  assert.match(learn,/localStorage\.setItem\(topicCacheKey\(targetCourse\)/);
  assert.doesNotMatch(learn,/db\.from\(|db\.rpc\(/);
});


test("Materials page strictly isolates level, course and PDF screens", async () => {
  const learn=await readFile(new URL("learn.js",root),"utf8");
  const page=await readFile(new URL("materials.html",root),"utf8");
  const css=await readFile(new URL("assets/phase4-materials-inline-1.css",root),"utf8");
  assert.match(learn,/section\.hidden=!active;section\.style\.display=active\?'block':'none'/);
  assert.match(page,/id="learnPdfMaterials" class="learn-pdf-materials" hidden/);
  assert.match(learn,/box\.hidden=!selectedCourse/);
  assert.match(css,/\.section\[hidden\].*display: none !important/);
});
