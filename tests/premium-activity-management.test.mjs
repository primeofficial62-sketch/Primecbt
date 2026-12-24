import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const admin = readFileSync(new URL("../admin/admin.html", import.meta.url), "utf8");
const api = readFileSync(new URL("../api/admin.js", import.meta.url), "utf8");

test("Premium admin exposes usage reporting and recent activity", () => {
  assert.match(admin, /Activity & usage management/);
  assert.match(admin, /Practice sessions today/);
  assert.match(admin, /Practice sessions · 30 days/);
  assert.match(admin, /AI explanations today/);
  assert.match(admin, /AI explanations · 30 days/);
  assert.match(admin, /Recent activity/);
  assert.match(admin, /premium_activity_get/);
  assert.match(api, /async premium_activity_get\(req\)/);
  assert.match(api, /practice_quota_sessions/);
  assert.match(api, /ai_quota_ledger/);
});

test("only Basic AI explanation quota is editable; ordinary practice remains unlimited", () => {
  assert.match(admin, /Basic AI explanation daily limit/);
  assert.match(admin, /ordinary Practice will remain unlimited/i);
  assert.match(api, /async premium_activity_limits_get\(req\)/);
  assert.match(api, /async premium_activity_limits_set\(req, res, b\)/);
  assert.match(api, /plan=eq\.free&feature=eq\.ai/);
  assert.match(api, /limit < 0 \|\| limit > 1000/);
  assert.match(api, /practice_unlimited: true/);
  assert.match(api, /premium_activity_limits_set:'pro_manage'/);
});

test("usage management never restores daily session or question caps to practice", () => {
  assert.match(admin, /Practice sessions are tracked for visibility only/);
  assert.match(admin, /no daily session or question cap/);
  assert.match(api, /Practice caps stay disabled/);
  assert.doesNotMatch(api, /plan_limits\?plan=eq\.free&feature=eq\.(general|quick|topic|timed|mock|past)/);
});
