import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const admin = readFileSync(new URL("../admin/admin.html", import.meta.url), "utf8");
const api = readFileSync(new URL("../api/admin.js", import.meta.url), "utf8");

test("Premium & Plans is placed under Academic Management", () => {
  assert.match(admin, /\{ id: 'pro', label: 'Premium & Plans', group: 'Academic Management', kind: 'pro', icon: 'crown' \}/);
  assert.match(admin, /id="premiumWorkspace"/);
  assert.match(admin, /data-premium-section/);\n  assert.match(admin, /Access & Testers/);\n  assert.match(admin, /Plans & Features/);\n  assert.match(admin, /Subscribers/);\n  assert.match(admin, /Payments & Activity/);\n  assert.doesNotMatch(admin, /data-premium-jump/);
});

test("restored admin entry reuses existing Premium management controls", () => {
  assert.match(admin, /else if \(sec\.kind === 'pro'\) renderPro\(\)/);
  assert.match(admin, /async function renderPro\(\)/);
  assert.match(admin, /api\('premium_get'\)/);
  assert.match(admin, /api\('premium_set'/);
  assert.match(admin, /api\('pro_get'\)/);
  assert.match(admin, /api\('pro_payments_list'/);
  assert.match(admin, /api\('premium_unlimited_list'/);
});

test("Premium management keeps the central server-side entitlement and practice safeguards", () => {
  assert.match(api, /async premium_get\(/);
  assert.match(api, /async premium_set\(/);
  assert.match(api, /premium_plan_features/);
  assert.match(api, /unlimited_practice/);
  assert.match(admin, /Practice remains free and unlimited for every signed-in student/);
});
