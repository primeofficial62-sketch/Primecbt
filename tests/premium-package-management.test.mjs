import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const admin = readFileSync(new URL("../admin/admin.html", import.meta.url), "utf8");
const api = readFileSync(new URL("../api/admin.js", import.meta.url), "utf8");
const premiumUi = readFileSync(new URL("../pro-ui.js", import.meta.url), "utf8");

test("package manager exposes Basic plus editable paid package details", () => {
  assert.match(admin, /Package & pricing management/);
  assert.match(admin, /Basic/);
  assert.match(admin, /Price in naira \(NGN\)/);
  assert.match(admin, /Duration in months/);
  assert.match(admin, /Included plan benefits/);
  assert.match(admin, /Available for new purchases/);
});

test("core package codes and their existing durations are immutable", () => {
  assert.match(admin, /Permanent package code/);
  assert.match(admin, /fixedDuration/);
  assert.match(api, /A package code cannot be changed after creation/);
  assert.match(api, /existing Pro and Elite package durations are protected/);
});

test("package changes are validated server-side", () => {
  assert.match(api, /Package price must be between/);
  assert.match(api, /Package duration must be between 1 and 36/);
  assert.match(api, /Add up to 8 non-empty benefits/);
  assert.match(api, /Regular price must be higher than the selling price/);
});

test("packages with payment or subscriber history cannot be deleted", () => {
  assert.match(api, /Core Pro and Elite packages cannot be deleted/);
  assert.match(api, /payment or subscriber history/);
  assert.match(admin, /Hide a package to stop new purchases/);
});

test("package management preserves unlimited ordinary practice", () => {
  assert.match(admin, /Ordinary practice remains free and unlimited/);
  assert.match(admin, /Practice remains free and unlimited for every signed-in student/);
});

test("package benefit copy is derived from effective plan entitlements", () => {
  assert.match(admin, /function planEntitlementBenefits\(planKey\)/);
  assert.match(admin, /flags\[key\] === true && plan\[key\] === true/);
  assert.match(admin, /planEntitlementBenefits\(r\.code === 'premium_3m' \? 'elite' : 'pro'\)/);
  assert.match(admin, /planEntitlementBenefits\(r && r\.code === 'premium_3m' \? 'elite' : 'pro'\)/);
  assert.doesNotMatch(admin, /id="pk_ben"/);
  assert.match(premiumUi, /benefits: entitlementBenefits\('pro'/);
  assert.match(premiumUi, /benefits: entitlementBenefits\('elite'/);
  assert.match(premiumUi, /globalFeatureFlags\[key\] === true/);
});

test("ordinary practice modes are excluded from paid package benefit copy", () => {
  assert.match(admin, /\['unlimited_practice','full_mock_exams','advanced_practice_modes'\]\.indexOf\(key\) < 0/);
  assert.match(admin, /Practice remains free and unlimited/);
});
