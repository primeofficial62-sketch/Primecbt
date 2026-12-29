import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const root = new URL("../", import.meta.url);
const read = async (path) => {
  const source = await readFile(new URL(path, root), "utf8");
  const cssPath = path === "materials.html" ? "assets/phase4-materials-inline-1.css" :
    path === "pdf-reader.html" ? "assets/phase4-pdf-reader-inline-1.css" : null;
  return cssPath ? source + "\\n" + await readFile(new URL(cssPath, root), "utf8") : source;
};

const pages = ["materials.html", "material-details.html", "course-topics.html", "pdf-reader.html", "downloads.html"];
const requiredPalette = ["#070D1C", "#10192B", "#31D3A2"];

test("Materials ecosystem uses the PRIME CBT navy and mint palette", async () => {
  for (const path of pages) {
    const source = await read(path);
    for (const color of requiredPalette) assert.ok(source.toLowerCase().includes(color.toLowerCase()), path + " is missing " + color);
  }
  const materials = await read("materials.html");
  assert.match(materials, /theme-color" content="#070D1C"/);
  assert.doesNotMatch(materials, /#C65D1E|#0D0D0D|#00E5B0/i);
});

test("PDF reader renders page thumbnails on demand instead of eagerly rendering every page", async () => {
  const reader = await read("pdf-reader.html");
  assert.match(reader, /thumbIO\s*=\s*new IntersectionObserver/);
  assert.match(reader, /rootMargin:\s*'220px 0px'/);
  assert.match(reader, /renderThumbnail\(Number\(entry\.target\.dataset\.pageNo\),entry\.target\)/);
  assert.match(reader, /while\(thumbCache\.size>48\)/);
  assert.doesNotMatch(reader, /Promise\.all\(\[renderThumbBatch\(\),renderThumbBatch\(\)\]\)/);
});

test("Materials course PDF navigation continues to open the dedicated PDF reader", async () => {
  const learn = await read("learn.js");
  const details = await read("material-details.html");
  const topics = await read("course-topics.html");
  assert.match(learn, /pdf-reader\.html\?id=/);
  assert.match(details, /pdf-reader\.html\?id=/);
  assert.match(topics, /pdf-reader\.html\?id=/);
});

test("Student Materials loads the complete all-plan PDF catalogue while course-topic extraction uses current R2 PDFs", async () => {
  const learn = await read("learn.js");
  const topics = await read("course-topics.html");
  const catalogMigration = await read("supabase/migrations/20261229090000_lock_premium_plan_surfaces_until_live.sql");
  assert.match(learn, /getCourseMaterialsCatalog\(ownerId\)/);
  assert.match(learn, /Show every course PDF to every authenticated student/);
  assert.match(learn, /Include both current PRIME-CBT Worker\/R2 URLs and supported legacy Supabase URLs/);
  assert.doesNotMatch(learn, /\.like\(['"]file_url['"]/);
  assert.match(learn, /isPdfMaterial\(m\)/);
  assert.match(learn, /file_type,category,topic,created_at/);
  assert.match(learn, /get_course_topics_catalog/);
  assert.match(learn, /courseTopicDisplayKey/);
  assert.match(learn, /async function loadGeneralPdfMaterials\(\)/);
  assert.match(learn, /Not linked to a course yet/);
  assert.match(learn, /learnGeneralPdfMaterials/);
  const materialsPage = await read("materials.html");
  assert.match(materialsPage, /id="learnGeneralPdfMaterials"/);
  assert.match(materialsPage, /Other PDF resources/);
  assert.match(learn, /isPdfMaterial\(material\)/);
  assert.match(learn, /range\(offset,offset\+499\)/);
  assert.match(catalogMigration, /get_course_topics_catalog/);
  assert.match(catalogMigration, /jsonb_agg\(jsonb_build_object/);
  assert.match(learn, /const merged=await db\.rpc\('get_course_topics_catalog'/);
});


test("Materials provides a direct, accessible route to offline downloads", async () => {
  const materials = await read("materials.html");
  const downloads = await read("downloads.html");
  assert.match(materials, /href="downloads\.html"[^>]*aria-label="Open offline downloads"/);
  assert.match(materials, /materials-downloads-link/);
  assert.match(downloads, /id="downloadListContainer"/);
  assert.match(downloads, /PrimeDownloads/);
});

test("Materials library cards use the shared navy-and-mint design without inline blue overrides", async () => {
  const materials = await read("materials.html");
  const learn = await read("learn.js");
  assert.match(materials, /\.learn-choice-card\s*\{[\s\S]*?border:\s*1px solid var\(--border\)/);
  assert.match(materials, /\.learn-choice-card\s*\{[\s\S]*?background:\s*var\(--glass\)/);
  assert.match(materials, /#learnPdfMaterials \.learn-pdf-card\s*\{[\s\S]*?border:1px solid var\(--border\)/);
  assert.doesNotMatch(materials, /#365578|#122746|#0C1D37|#173453|#102644/i);
  const start = learn.indexOf("function renderCourses(){");
  const end = learn.indexOf("\nfunction openLevel(", start);
  const renderer = learn.slice(start, end);
  assert.doesNotMatch(renderer, /css\.setProperty/);
  assert.match(renderer, /class="learn-choice-card course-card"/);
});


test("PDF topic extraction validates candidates against the material_topics insert policy", async () => {
  const learn = await read("learn.js");
  const supabase = await read("supabase/migrations/20261229091500_allow_short_academic_material_topics.sql");
  assert.match(learn, /function normalizeExtractedMaterialTopics\(values\)/);
  assert.match(learn, /topic\.length<2\|\|topic\.length>80\|\|!key\|\|!isReadableLearnTopic\(topic\)\|\|seen\.has\(key\)/);
  assert.match(learn, /normalizeExtractedMaterialTopics\(await extractMaterialTopics\(m\.file_url\)\)/);
  assert.match(learn, /topic_key:materialTopicDbKey\(topic\)/);
  assert.match(supabase, /length\(btrim\(topic\)\) >= 2/);
});

test("Materials course library filters profile-selected courses per level and falls back to the full catalogue", async () => {
  const materials = await read("materials.html");
  const learn = await read("learn.js");
  assert.match(materials, /id="learnCourseScopeTabs"/);
  assert.match(materials, /data-learn-course-scope="saved"[^>]*>My Courses/);
  assert.match(materials, /data-learn-course-scope="all"[^>]*>Other Courses/);
  assert.match(learn, /student_department_courses/);
  assert.match(learn, /department_courses/);
  assert.match(learn, /savedForLevel/);
  assert.match(learn, /otherForLevel=allForLevel\.filter/);
  assert.match(learn, /tabs\.hidden=!courseScopeReady\|\|!hasSavedForLevel/);
  assert.match(learn, /courseScope='all'/);
});

test("PDF reading progress preserves the newest local checkpoint and retries cloud sync when online", async () => {
  const reader = await read("pdf-reader.html");
  assert.match(reader, /const progressTimestampKey = id => progressKey\(id\) \+ '_updated_at'/);
  assert.match(reader, /storeReadingProgressCheckpoint\(materialId, page, checkpointAt\)/);
  assert.match(reader, /remoteTimestamp >= localTimestamp/);
  assert.match(reader, /remotePage <= totalPages/);
  assert.match(reader, /window\.addEventListener\('online',[\s\S]*?queueProgressSync\(true\)/);
  assert.match(reader, /window\.addEventListener\('pagehide',[\s\S]*?storeReadingProgressCheckpoint/);
  assert.match(reader, /document\.addEventListener\('visibilitychange',[\s\S]*?storeReadingProgressCheckpoint/);
  assert.doesNotMatch(reader, /storeSet\(progressKey\(material/);
});

test("PDF reader enforces a strict canvas pixel cap and bounded mobile rendering", async () => {
  const reader = await read("pdf-reader.html");
  assert.match(reader, /const MAX_ACTIVE = 2/);
  assert.match(reader, /const MAX_CANVAS_PIXELS = 6e6/);
  assert.match(reader, /if \(cssW \* cssH \* dpr \* dpr > MAX_CANVAS_PIXELS\) dpr = Math\.sqrt\(MAX_CANVAS_PIXELS \/ \(cssW \* cssH\)\)/);
  assert.doesNotMatch(reader, /dpr = Math\.max\(0\.8, Math\.sqrt\(MAX_CANVAS_PIXELS/);
  assert.match(reader, /overflow:\s*auto;[\s\S]*?-webkit-overflow-scrolling:\s*touch/);
  assert.match(reader, /const MIN_ZOOM = 0\.5, MAX_ZOOM = 3/);
  assert.match(reader, /const nearIO =|nearIO = new IntersectionObserver/);
  assert.match(reader, /rootMargin:\s*'1000px 0px'/); // render just ahead of the reader
  assert.match(reader, /rootMargin:\s*'1400px 0px'/); // release distant page canvases sooner
  assert.doesNotMatch(reader, /rootMargin:\s*'3500px 0px'/);
  assert.match(reader, /cancelRender\(n\);[\s\S]*?c\.width = 0; c\.height = 0/);
});
