import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const read = (path) => readFile(new URL("../" + path, import.meta.url), "utf8");

test("PDF reader exposes study actions only after a PDF has actually opened", async () => {
  const html = await read("pdf-reader.html");
  assert.match(html, /const studyReady = !!pdfDoc && totalPages > 0 && !!material && !!material\.id/);
  assert.match(html, /let data = await response\.json\(\)/);
  assert.doesNotMatch(html, /const data = await response\.json\(\)[\s\S]{0,900}data = \{ \.\.\.data, flashcards \}/);
});

test("study-tools API generates and validates material flashcards", async () => {
  const handler = await read("src/handlers/study-tools.mjs");
  assert.match(handler, /if \(action === "flashcards"\)/);
  assert.match(handler, /Create 8 to 12 high-quality active-recall flashcards/);
  assert.match(handler, /flashcards\.length < 4/);
  assert.match(handler, /return await reply\(\{ title: mat\.title \|\| "Material", clipped: materialText\.length >= MAX_CHARS, flashcards \}\)/);
});

test("study-tools API recognises extensionless and signed R2 PDFs by content", async () => {
  const handler = await read("src/handlers/study-tools.mjs");
  assert.match(handler, /const isPdf = extension === "pdf" \|\| mimeType\.includes\("application\/pdf"\)/);
  assert.match(handler, /const pdfSignature = bytes\[0\] === 0x25 && bytes\[1\] === 0x50 && bytes\[2\] === 0x44 && bytes\[3\] === 0x46/);
  assert.match(handler, /if \(isPdf && !pdfSignature\)/);
  assert.match(handler, /export async function readMaterialBytes\(mat, env\)/);
  assert.match(handler, /const materialFile = await readMaterialBytes\(mat, env\)/);
  assert.match(handler, /env\.PDF_BUCKET\.get\(key\)/);
  assert.match(handler, /HMAC/);
});

test("AI Learning Tools supports extensionless R2 materials and its clean Cloudflare route", async () => {
  const page = await read("ai-learning-tools.html");
  const worker = await read("src/index.mjs");
  assert.match(page, /fetch\("\/api\/materials"/);
  assert.doesNotMatch(page, /sb\.from\("materials"\)/);
  assert.match(page, /m\.file_type\|\|m\.mime_type/);
  assert.match(worker, /Let Cloudflare Assets resolve clean URLs itself/);
  assert.match(worker, /assetResponse = await env\.ASSETS\.fetch\(request\)/);
});

test("PDF thumbnail drawer controls remain above the document page layers", async () => {
  const css = await read("assets/phase4-pdf-reader-inline-1.css");
  assert.match(css, /\.reader-drawer\{position:fixed;z-index:1200;isolation:isolate/);
  assert.match(css, /\.drawer-tabs\{position:relative;z-index:3/);
  assert.match(css, /\.drawer-content\{position:relative;z-index:2/);
  assert.match(css, /\.thumb-item canvas\{pointer-events:none/);
});


test("Cloudflare post-deploy verification checks both AI Learning Tools URLs", async () => {
  const workflow = await read(".github/workflows/deploy-cloudflare.yml");
  assert.ok(workflow.includes('for path in ["/ai-learning-tools.html", "/ai-learning-tools"]'));
  assert.ok(workflow.includes("AI_LEARNING_TOOLS"));
  assert.ok(workflow.includes("PRIME AI Learning Studio"));
  assert.ok(workflow.includes("Explore your AI tools"));
});


test("PDF practice never reveals correctness or explanations during the exam", async () => {
  const html = await read("pdf-reader.html");
  const renderStart = html.indexOf("function pdfPracticeRenderQuestion()");
  const finishStart = html.indexOf("function pdfPracticeStartClock()");
  const correctionsStart = html.indexOf("function pdfPracticeShowCorrections()");
  assert.ok(renderStart >= 0 && finishStart > renderStart && correctionsStart > finishStart);
  const examRenderer = html.slice(renderStart, finishStart);
  assert.doesNotMatch(examRenderer, /answer_index|Correct answer:|explanation|\.right|\.wrong/);
  const corrections = html.slice(correctionsStart, html.indexOf("$('pdfPracticeFab').addEventListener", correctionsStart));
  assert.match(corrections, /if\(!pdfPractice\.finished\|\|!pdfPractice\.questions\.length\)return/);
  assert.match(html, /id="pdfPracticeCorrections">Review answers &amp; explanations/);
});

test("PDF practice is an opaque full-screen workspace without a PRIME CBT brand header", async () => {
  const html = await read("pdf-reader.html");
  const css = await read("assets/phase4-pdf-reader-inline-1.css");
  assert.match(html, /id="pdfPracticeTitle">Practice with this PDF/);
  assert.doesNotMatch(html.slice(html.indexOf('id="pdfPracticeOverlay"'), html.indexOf('</section>', html.indexOf('id="pdfPracticeOverlay"'))), /PRIME CBT/);
  assert.match(css, /body\.pdf-practice-active #pdfPracticeOverlay[\s\S]*background:#070D1C!important/);
  assert.match(css, /height:100dvh!important;max-height:100dvh!important/);
});


test("PRIME AI Learning Studio 2.0 removes redundant launchers and exposes focused workspaces", async () => {
  const page = await read("ai-learning-tools.html");
  const home = await read("home.html");
  assert.ok(page.includes('<title>PRIME AI Learning Studio | PRIME-CBT</title>'));
  assert.ok(page.includes('Learn smarter.<br><span>Study deeper.</span>'));
  assert.ok(page.includes('aria-label="Explore your AI tools"'));
  assert.equal((page.match(/class="studio-tool-card/g) || []).length, 8);
  for (const mode of ["mastery_test", "exam_insights", "audio_explainer", "video_recommendations", "mind_map"]) {
    assert.ok(page.includes('data-studio-mode="' + mode + '"'), "missing launcher for " + mode);
  }
  for (const removed of ["ai-quiz", "study-plan", "compare-documents", "quick-revision", "maths-statistics"]) {
    assert.ok(!page.includes('data-studio-tool="' + removed + '"'), "obsolete launcher remains: " + removed);
  }
  assert.ok(!page.includes('class="studio-tutor-link"'));
  assert.ok(page.includes('data-studio-tool="formula-library"'));
  assert.ok(page.includes('id="formulaLibraryPanel"'));
  assert.ok(page.includes('id="formulaCourseGrid"'));
  assert.ok(page.includes('index_existing_material'));
  assert.ok(page.includes('Formula Library · '));
  assert.ok(page.includes('body:not(.studio-tool-page) main.wrap>section.panel'));
  assert.ok(page.includes('id="primeIntelligenceWorkspace"'));
  for (const activity of ["ask", "explain", "solve", "research"]) assert.ok(page.includes('data-prime-activity="' + activity + '"'));
  assert.ok(page.includes('id="primeSimpleSubmit"'));
  assert.ok(page.includes('data-studio-filter="practice"'));
  assert.ok(page.includes('data-studio-filter="understand"'));
  assert.ok(page.includes('data-studio-filter="progress"'));
  assert.ok(page.includes('studioToolSearch'));
  assert.ok(page.includes('--bg:#070D1C'));
  assert.ok(page.includes('--green:#31D3A2'));
  assert.ok(home.includes('id="aiLearningToolsQuickAction"'));
  assert.ok(home.includes('<span>AI Learning Studio</span>'));
});

test("PRIME AI Learning Studio exposes dedicated routes for retained tools", async () => {
  const page = await read("ai-learning-tools.html");
  for (const tool of ["mastery-test","exam-insights","audio-explainer","video-recommendations","mind-maps","weakness-detector","intelligence-workspace","formula-library"]) {
    assert.ok(page.includes('data-studio-tool="' + tool + '"'), "missing dedicated route for " + tool);
  }
  assert.ok(page.includes("location.href='/ai-learning-tools?tool='"));
  assert.ok(page.includes("new URLSearchParams(location.search).get('tool')"));
  assert.ok(page.includes("studio-tool-page"));
  assert.ok(page.includes("Back to AI Learning Studio"));
  assert.ok(page.includes("studio-page-panel"));
  assert.ok(page.includes('id="formulaLibraryPanel"'));
  assert.ok(page.includes('id="primeIntelligenceWorkspace"'));
});
