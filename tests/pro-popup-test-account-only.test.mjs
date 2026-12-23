import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const source = readFileSync(new URL("../pro-ui.js", import.meta.url), "utf8");

test("private plan popup requires the server-side allowlist RPC", () => {
  assert.match(source, /db\.rpc\('prime_pro_popup_status'\)/);
  assert.match(source, /access\.enabled === true && access\.allowed === true/);
  assert.match(source, /\.catch\(function \(err\) \{[\s\S]*?popupAllowed = false/);
});

test("automatic and manually opened plan popups fail closed for non-test accounts", () => {
  assert.match(source, /if \(!popupAllowed \|\| !introOn \|\| !st/);
  assert.match(source, /async function openPlans\(\) \{[\s\S]*?if \(!await loadPopupAccess\(true\)\)/);
  assert.match(source, /function openIntro\(\) \{ return openPlans\(\); \}/);
});

test("public accounts do not receive a Manage Your Plan banner or popup entry point", () => {
  assert.match(source, /if \(!s \|\| !popupAllowed\) return/);
});
