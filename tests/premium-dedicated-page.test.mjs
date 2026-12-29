import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const page = readFileSync(new URL("../premium.html", import.meta.url), "utf8");
const proUi = readFileSync(new URL("../pro-ui.js", import.meta.url), "utf8");
const homeCss = [
  readFileSync(new URL("../assets/phase4-home-inline-2.css", import.meta.url), "utf8"),
  readFileSync(new URL("../assets/phase4-home-inline-3.css", import.meta.url), "utf8")
].join('\\n');

test("dedicated Premium page is a standalone authenticated app page", () => {
  assert.match(page, /<title>PRIME CBT Premium<\/title>/);
  assert.match(page, /data-prime-premium-page/);
  assert.match(page, /auth\.getSession\(\)/);
  assert.match(page, /role_system_access_status/);
  assert.match(page, /PrimePro\.init\(client,\s*\{intro:false\}\)/);
  assert.match(page, /PrimePro\.openPlans\(\)/);
  assert.doesNotMatch(page, /prime-pro-popup\.js/);
});

test("Premium page renders the existing plan catalogue as page content, not a modal", () => {
  assert.match(proUi, /var pageMode = document\.body\.hasAttribute\('data-prime-premium-page'\)/);
  assert.match(proUi, /o\.setAttribute\('role', pageMode \? 'main' : 'dialog'\)/);
  assert.match(proUi, /id="prime-premium-page-mode"/);
  assert.match(proUi, /position:relative!important;inset:auto!important/);
  assert.match(proUi, /pageMode \? 'PRIME CBT Premium' : 'Manage Your Plan'/);
  assert.match(proUi, /pageMode \? '&#8592;' : '&#10005;'/);
});

test("dedicated Premium page retains database-driven plan and payment functionality", () => {
  assert.match(proUi, /db\.rpc\('premium_plan_catalog'\)/);
  assert.match(proUi, /db\.functions\.invoke\('paystack-init'/);
  assert.match(proUi, /db\.functions\.invoke\('paystack-verify'/);
  assert.match(proUi, /currentId = st\.is_unlimited/);
});

test("dedicated Premium page reserves space for the fixed bottom navigation", () => {
  assert.match(proUi, /calc\(96px \+ env\(safe-area-inset-bottom,0px\)\)!important/);
});

test("student Home does not expose a Premium dropdown entry", () => {
  const home = readFileSync(new URL("../home.html", import.meta.url), "utf8");
  assert.doesNotMatch(home, /primeGoProEntry|prime-pro-popup\.js|PRIME CBT Premium/);
});

test("student Profile exposes Premium only through a hidden server-gated tester shortcut", () => {
  const profile = readFileSync(new URL("../profile.html", import.meta.url), "utf8");
  assert.doesNotMatch(profile, /My Plan|PrimePro\.init/);
  assert.match(profile, /id="premiumTestShortcut"[^>]*hidden/);
  assert.match(profile, /premiumGate\.data\.can_manage === true/);
  assert.match(profile, /premiumGate\.data\.premium_mode === 'live'/);
  assert.match(profile, /premiumGate\.data\.premium_mode === 'test'/);
  assert.match(profile, /premiumGate\.data\.is_tester === true/);
  assert.match(profile, /profilePlanBadge[^>]*hidden/);
  assert.match(profile, /launchAccess\.launch_mode !== 'live'/);
  assert.match(profile, /href="practice-history\.html"/);
});

test("Premium plan catalogue and receipt retain PRIME CBT branding", () => {
  const quota = readFileSync(new URL("../quota.js", import.meta.url), "utf8");
  const receipt = readFileSync(new URL("../pro.js", import.meta.url), "utf8");
  assert.match(proUi, /title = 'PRIME CBT Premium';/);
  assert.match(proUi, /title = 'PRIME CBT Premium is active';/);
  assert.doesNotMatch(quota, /PRIME CBT Premium includes:|Upgrade to Premium/);
  assert.match(receipt, /Open PRIME CBT Premium/);
});

test("student Home does not load Premium entry styling", () => {
  const home = readFileSync(new URL("../home.html", import.meta.url), "utf8");
  assert.doesNotMatch(home, /primeGoProEntry/);
});

test("student Home does not load the Premium intro popup", () => {
  const home = readFileSync(new URL("../home.html", import.meta.url), "utf8");
  assert.doesNotMatch(home, /prime-pro-popup\.js|primeGoProEntry/);
});

test("Premium plan selector uses the final Basic, Pro and Elite presentation", () => {
  assert.match(proUi, /description: 'Your foundation for effective exam preparation\.'/);
  assert.match(proUi, /description: 'More practice, deeper insights and better preparation/);
  assert.match(proUi, /description: 'The complete premium learning experience/);
  assert.match(proUi, /Your learning\. Your advantage\./);
  assert.match(proUi, /return Number\(plan\.price \|\| 0\) <= 0 \? 'FREE'/);
  assert.match(proUi, /compactBenefitGroups\(plan\)/);
  assert.match(proUi, /'AI PDF Assistant'/);
  assert.match(proUi, /'AI Image Assistant'/);
  assert.match(proUi, /'Everything in Pro'/);
  assert.match(proUi, /'3 Months of Access'/);
  assert.match(proUi, /data-index="0" aria-pressed="true">Basic/);
  assert.match(proUi, /data-index="1" aria-pressed="false">Pro/);
  assert.match(proUi, /data-index="2" aria-pressed="false">Elite/);
  assert.match(proUi, /db\.functions\.invoke\('paystack-init'/);
});

test("dedicated Premium page uses the rebuilt full-width PRIME CBT plan experience", () => {
  assert.match(proUi, /prime-premium-page-mode/);
  assert.match(proUi, /radial-gradient\(ellipse at 50% 0%/);
  assert.match(proUi, /#pp-plans \.mp-tabs\{display:grid!important;grid-template-columns:repeat\(3,minmax\(0,1fr\)\)/);
  assert.match(proUi, /#pp-plans \.mp-card\{width:100%!important;min-height:0!important/);
  assert.match(proUi, /#pp-plans \.mp-unsure\{display:none!important/);
  assert.match(proUi, /class="mp-plan-name"/);
  assert.match(proUi, /class="mp-period"/);
  assert.match(proUi, /plan\.id !== 'basic'/);
  assert.match(proUi, /durationTxt\(plan\)/);
});


test("student accounts cannot open the Premium page directly", () => {
  assert.match(page, /if\(role==='student'\)\{[\s\S]*?client\.rpc\('pro_status'\)/);
  assert.match(page, /access\.premium_mode!=='live' && !testPlanAccess/);
  assert.match(page, /access\.is_tester===true \|\| access\.is_preview===true/);
  assert.match(page, /role==='admin'\|\|role==='super_admin'\|\|role==='owner'/);
  assert.match(page, /window\.location\.replace\('admin\/admin\.html'\)/);
});

test("student Profile Premium shortcut appears only when server confirms plan management is enabled", () => {
  const profile = readFileSync(new URL("../profile.html", import.meta.url), "utf8");
  assert.match(profile, /id="premiumTestShortcut"[^>]*hidden/);
  assert.match(profile, /premiumGate\.data\.can_manage === true/);
  assert.match(profile, /premiumGate\.data\.premium_mode === 'live'/);
  assert.match(profile, /href="practice-history\.html"/);
  assert.match(profile, /My Year in Review/);
});

test("student Home has no Premium dropdown entry or Premium popup loader", () => {
  const home = readFileSync(new URL("../home.html", import.meta.url), "utf8");
  assert.doesNotMatch(home, /primeGoProEntry|prime-pro-popup\.js|PRIME CBT Premium/);
});


test("Basic subscribers can select either paid tier and receive an explicit Subscribe Now action", () => {
  const start = proUi.indexOf("if (isCurrent) {");
  const end = proUi.indexOf("\n    }\n\n    tabs.forEach", start);
  const actions = proUi.slice(start, end);
  assert.match(actions, /continueBtn\.textContent = 'Subscribe Now'/);
  assert.doesNotMatch(actions, /Upgrade to Pro first/);
  assert.match(actions, /continueBtn\.disabled = false;[\s\S]*?continueBtn\.textContent = 'Subscribe Now'/);
  assert.match(actions, /else if \(!canStartCheckout\)/);
});


test("Basic users can render an enabled Subscribe Now action for Pro and Elite without undefined state", () => {
  const start = proUi.indexOf("function render() {");
  const end = proUi.indexOf("\n    tabs.forEach(function (tab)", start);
  const render = proUi.slice(start, end);
  assert.match(render, /else if \(plan\.id === 'basic'\)/);
  assert.doesNotMatch(render, /\bisBasic\b/);
  assert.match(render, /continueBtn\.disabled = false;[\s\S]*?continueBtn\.textContent = 'Subscribe Now'/);
});
