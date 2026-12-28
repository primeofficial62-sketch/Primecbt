import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const root = new URL("../", import.meta.url);
const read = (path) => readFile(new URL(path, root), "utf8");

test("Materials search filters both course topics and PDF materials", async () => {
  const learn = await read("learn.js");
  const page = await read("materials.html");
  assert.match(learn, /courseMaterials\.filter\(m=>\[m\.title,m\.topic\]\.join\(' '\)\.toLowerCase\(\)\.includes\(query\)\)/);
  assert.match(learn, /renderTopics\(\);renderCoursePdfMaterials\(\)/);
  assert.match(page, /Search levels, courses, topics or PDFs/);
  assert.match(learn, /No matching PDF materials/);
});
