import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const studentFiles = [
  "quota.js",
  "ai-assistant-chat.js",
  "src/index.mjs",
  "src/handlers/explain.mjs",
  "practice-setup.html",
  "cbt.html",
  "gpa-cgpa-planner.html",
  "material-details.html",
  "pdf-reader.html",
  "prime-ai-access.js",
  "index.ts"
].map(path => [path, readFileSync(new URL("../" + path, import.meta.url), "utf8")]);

test("normal student flows contain no Premium upgrade, plan or checkout entry points", () => {
  for (const [path, source] of studentFiles) {
    assert.doesNotMatch(source, /Upgrade to PRIME CBT|Upgrade to Premium|View Plans|premium\.html/, path);
  }
});

test("daily-limit notices remain helpful without promoting Premium", () => {
  const quota = studentFiles.find(([path]) => path === "quota.js")[1];
  assert.match(quota, /midnight \(Lagos time\)/);
  assert.match(quota, /Got it/);
  assert.doesNotMatch(quota, /Premium|Upgrade|PRO/);
});

test("restricted feature messages direct students back to ordinary learning", () => {
  const setup = studentFiles.find(([path]) => path === "practice-setup.html")[1];
  const cbt = studentFiles.find(([path]) => path === "cbt.html")[1];
  assert.match(setup, /This mode is not currently available for this account/);
  assert.match(cbt, /This mode is not currently available for this account/);
  assert.match(setup, /Back to practice/);
  assert.match(cbt, /Back to practice/);
});
