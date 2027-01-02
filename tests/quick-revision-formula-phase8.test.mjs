import test from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { readFile } from "node:fs/promises";
const root = new URL("../", import.meta.url);
const read = (path) => readFile(new URL(path, root), "utf8");

test("Formula Library replaces the old Quick Revision launcher with a course-based catalogue", async () => {
  const page = await read("ai-learning-tools.html");
  assert.match(page, /id="formulaLibraryPanel"/);
  assert.match(page, /id="formulaCourseGrid"/);
  assert.match(page, /data-studio-tool="formula-library"/);
  assert.doesNotMatch(page, /data-studio-tool="quick-revision"/);
  assert.match(page, /class="studio-legacy-tools" hidden/);
  assert.match(page, /index_existing_material/);
  assert.match(page, /Formula Library · /);
  const handler = await read("src/handlers/ai-intelligence.mjs");
  assert.match(handler, /Do not invent or silently correct equations/);
});

test("Formula Library indexes course materials and uses the existing source-grounded AI task pipeline", async () => {
  const page = await read("ai-learning-tools.html");
  const worker = await read("src/index.mjs");
  const handler = await read("src/handlers/ai-intelligence.mjs");
  assert.match(page, /action:"formula_library"/);
  assert.match(page, /material_ids:group\.items\.slice\(0,8\)/);
  assert.match(page, /course_code:group\.course/);
  assert.match(handler, /action === "formula_library"/);
  assert.match(handler, /semanticSearch\(env,url,key,token,userId,query/);
  assert.match(handler, /slice\(0,8\)/);
  assert.match(handler, /course_material/);
  assert.match(handler, /loadTursoCourseMaterial/);
  assert.match(handler, /FROM course_materials m LEFT JOIN courses c/);
  assert.match(handler, /m\.status='mapped'/);
  assert.match(handler, /api\/material-pdf\//);
  assert.match(worker, /smart_revision_planner/);
  assert.match(worker, /action === "formula_library"\) return "ai_summaries"/);
});

test("AI Learning Studio inline browser scripts parse", async () => {
  const page = await read("ai-learning-tools.html");
  const scripts = [...page.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(match => match[1]);
  assert.ok(scripts.length >= 3, "Studio should include its interactive scripts");
  for (const script of scripts) assert.doesNotThrow(() => new vm.Script(script));
});

test("Formula Library batches all selected course documents behind one AI usage reservation", async () => {
  const page = await read("ai-learning-tools.html");
  const worker = await read("src/index.mjs");
  assert.match(page, /action:"formula_library"/);
  const scan = page.slice(page.indexOf("async function scanCourse"), page.indexOf("if(select.options.length>1)", page.indexOf("async function scanCourse")));
  assert.doesNotMatch(scan, /action:"index_existing_material"/);
  assert.match(worker, /if \(action === "formula_library"\) return "ai_summaries"/);
});

test("Formula Library reads signed PRIME R2 materials through the shared bucket reader", async () => {
  const handler = await read("src/handlers/ai-intelligence.mjs");
  const reader = await read("src/handlers/study-tools.mjs");
  assert.match(handler, /import \{ extractOfficeText, readMaterialBytes \} from "\.\/study-tools\.mjs"/);
  assert.match(handler, /readMaterialBytes\(material,env\)/);
  assert.match(reader, /export async function readMaterialBytes\(mat, env\)/);
  assert.match(reader, /env\.PDF_BUCKET\.get\(key\)/);
  assert.match(handler, /This material is not stored on a trusted PRIME file host/);
});

test("AI Learning Studio opens tool routes without first painting the full directory", async () => {
  const page = await read("ai-learning-tools.html");
  const bootstrap = page.indexOf("document.documentElement.classList.add('studio-tool-route')");
  const stylesheet = page.indexOf("<style>");
  assert.ok(bootstrap >= 0 && bootstrap < stylesheet, "workspace route must be identified before first paint");
  assert.match(page, /html\.studio-tool-route body \.studio-hero/);
  assert.match(page, /data-studio-target="formulaLibraryPanel"/);
  assert.match(page, /\.formula-course-button\{background:#10192B!important/);
});
