import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const source = readFileSync(new URL("../pro-ui.js", import.meta.url), "utf8");
const screenStart = source.indexOf("async function openPlans()");
const screenEnd = source.indexOf("async function buy(", screenStart);
const screen = source.slice(screenStart, screenEnd);

test("Manage Your Plan uses a blended deep-navy screen with mint active selection", () => {
  assert.match(screen, /background:#070D1C!important;background-color:#070D1C!important;background-image:none!important/);
  assert.match(screen, /\.mp-tab\[aria-pressed="true"\]\{background:#31D3A2/);
  assert.match(screen, /\.mp-tab\{[^}]*background:#10192B/);
  assert.match(screen, /\.mp-card\{[^}]*background:#101F35/);
  assert.match(screen, /\.mp-continue\{[^}]*background:#31D3A2/);
  assert.match(screen, /mp-orb-wrap:before/);
});

test("plan selector follows Basic, Pro, Elite and updates its sliding indicator", () => {
  assert.match(screen, /data-index="0" aria-pressed="true">Basic/);
  assert.match(screen, /data-index="1" aria-pressed="false">Pro/);
  assert.match(screen, /data-index="2" aria-pressed="false">Elite/);
  assert.match(screen, /indicator\.style\.setProperty\('--mp-index', String\(selectedIndex\)\)/);
});

test("plan content comes from the existing Supabase plan status and free limits", () => {
  assert.match(screen, /Array\.isArray\(st\.plans\)/);
  assert.match(screen, /st\.basic_benefits/);
  assert.match(screen, /db\.rpc\('premium_plan_catalog'\)/);
  assert.match(screen, /entitlementBenefits\('pro'/);
  assert.match(screen, /entitlementBenefits\('elite'/);
  assert.match(screen, /globalFeatureFlags\[key\] === true/);
  assert.match(screen, /plan\.benefits/);
  assert.match(screen, /durationTxt\(proPlan\)/);
  assert.match(screen, /durationTxt\(elitePlan\)/);
});

test("current and unlimited plans cannot be purchased again from the browser", () => {
  assert.match(screen, /if \(isCurrent\) \{[\s\S]*?continueBtn\.disabled = true/);
  assert.match(screen, /currentId === 'unlimited'[\s\S]*?continueBtn\.disabled = true/);
  assert.match(screen, /buy\(plan\.code, continueBtn\)/);
  assert.match(source, /db\.functions\.invoke\('paystack-init', \{ body: \{ package_code: code \} \}\)/);
});

test("one-week trial control is omitted when the backend has no trial support", () => {
  assert.doesNotMatch(screen, /mp-trial|trial-toggle|trialToggle|Try a plan for 1 week/);
});


test("Manage Your Plan title has no separate coloured panel and the logo is centered", () => {
  assert.match(screen, /\.mp-head\{[^}]*background:transparent!important;background-color:transparent!important;border:0!important/);
  assert.match(screen, /\.mp-orb-wrap\{[^}]*width:100%[^}]*justify-content:center/);
  assert.match(screen, /\.mp-orb\{display:grid!important;place-items:center!important;margin-inline:auto!important/);
  assert.match(screen, /touch-action:manipulation;pointer-events:auto/);
  assert.match(source, /closeHandled = false/);
  assert.match(source, /closeHandled = true/);
});
