import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const read = path => readFile(new URL(path, import.meta.url), "utf8");

test("R2 PDF catalogue is connected before or independently of academic course lookup", async () => {
  const learn = await read("../learn.js");
  const auth = learn.indexOf("user=session.user;learnResourcesAllowed=true;");
  const courses = learn.indexOf("fetch('/api/academic-courses?scope=materials'", auth);
  const generalLoader = learn.indexOf("async function loadGeneralPdfMaterials()");
  const courseLoader = learn.indexOf("async function loadCoursePdfMaterials()");
  assert.ok(auth >= 0, "Materials must establish the authenticated student session");
  assert.ok(courses > auth, "Academic course lookup must happen after authentication");
  assert.ok(courseLoader >= 0, "Course-scoped PDF loading must be available");
  if (generalLoader >= 0) {
    const generalLoadCall = learn.indexOf("await loadGeneralPdfMaterials();", auth);
    assert.ok(generalLoadCall > auth && generalLoadCall < courses,
      "When the independent catalogue is enabled, it must load after auth and before course lookup");
  } else {
    assert.ok(!learn.includes("loadGeneralPdfMaterials"),
      "Do not retain a stale global PDF loader when using course-scoped materials");
  }
});

test("student R2 catalogue paginates the actual bucket inventory instead of trusting registry rows", async () => {
  const handler = await read("../src/handlers/materials-catalog.mjs");
  assert.match(handler, /bucket\\.list\\(\\{prefix:"course-materials\\/",limit:1000/);
  assert.match(handler, /result\\.truncated/);
  assert.match(handler, /result\\.cursor/);
  assert.match(handler, /FROM course_materials m LEFT JOIN courses c/);
  assert.match(handler, /row\\?\\.status\\|\\|\\(row\\?"pending_review":"unregistered"\\)/);
  assert.doesNotMatch(handler, /titleOnlyPast/);
});
