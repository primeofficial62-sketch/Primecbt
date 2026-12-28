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

test("ordinary student flows contain no unsolicited Premium entry points", () => {
  for (const [path, source] of studentFiles) {
    if (path === "quota.js") continue;
    assert.doesNotMatch(source, /Upgrade to PRIME CBT|Upgrade to Premium|View Plans|premium\.html/, path);
  }
});

test("exhausted AI quota presents the requested branded Pro and Elite upgrade card", () => {
  const quota = studentFiles.find(([path]) => path === "quota.js")[1];
  assert.match(quota, /midnight \(Lagos time\)/);
  assert.match(quota, /primeQuotaUpgrade/);
  assert.match(quota, /Explore Pro & Elite/);
  assert.match(quota, /Continue with my free access/);
  assert.match(quota, /premium\.html/);
});

test("restricted feature messages direct students back to ordinary learning", () => {
  const setup = studentFiles.find(([path]) => path === "practice-setup.html")[1];
  const cbt = studentFiles.find(([path]) => path === "cbt.html")[1];
  assert.match(setup, /This mode is not currently available for this account/);
  assert.match(cbt, /This mode is not currently available for this account/);
  assert.match(setup, /Back to practice/);
  assert.match(cbt, /Back to practice/);
});
