import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const student = await readFile(new URL("../scripts/live-guardian-student.mjs", import.meta.url), "utf8");
const admin = await readFile(new URL("../scripts/live-guardian-admin.mjs", import.meta.url), "utf8");
const workflow = await readFile(new URL("../.github/workflows/live-guardian.yml", import.meta.url), "utf8");

test("student Guardian checks the actual PRIME CBT auth storage key", () => {
  assert.ok(student.includes('localStorage.getItem("prime-cbt-auth")'));
  assert.ok(!student.includes("ibuqvaqlkpcqqreybiec"));
});

test("student Guardian explicitly skips an email OTP challenge when CI has no inbox", () => {
  assert.ok(student.includes("/Verification code sent/i"));
  assert.ok(student.includes("result=skipped"));
  assert.ok(student.includes("no inbox access"));
});

test("admin Guardian skips only when the configured identity has no active sub-admin access", () => {
  assert.ok(admin.includes("/This account does not have active sub-admin access/i"));
  assert.ok(admin.includes("result=skipped"));
  assert.ok(admin.includes("result=failed"));
});

test("Guardian summary distinguishes passed, failed and skipped account tests", () => {
  assert.ok(workflow.includes("steps.student.outputs.result || steps.student.outcome"));
  assert.ok(workflow.includes("steps.admin.outputs.result || steps.admin.outcome"));
});
