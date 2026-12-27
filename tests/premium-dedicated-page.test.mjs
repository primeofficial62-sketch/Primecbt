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

test("Home profile dropdown entry routes to the dedicated Premium page independently of the one-time intro", () => {
  const popup = readFileSync(new URL("../prime-pro-popup.js", import.meta.url), "utf8");
  const home = readFileSync(new URL("../home.html", import.meta.url), "utf8") + "\\n" + homeCss;
  assert.match(home, /id="primeGoProEntry"/);
  assert.match(popup, /entry\.hidden = false/);
  assert.match(popup, /window\.location\.assign\('\/premium\.html'\)/);
  assert.match(popup, /if \(introSeen\) return/);
  assert.doesNotMatch(popup, /window\.PrimePro\.openPlans\(\);\s*\}\);/);
});

test("main Profile My Plan shortcut routes to the dedicated Premium page", () => {
  const profile = readFileSync(new URL("../profile.html", import.meta.url), "utf8");
  assert.match(profile, /id="planShortcut"/);
  assert.match(profile, /window\.location\.assign\('\/premium\.html'\)/);
  assert.doesNotMatch(profile, /\$\('planShortcut'\)\.addEventListener\('click',[\s\S]{0,180}?PrimePro\.openPlans\(\)/);
  assert.match(profile, /PrimePro\.init\(sb, \{ intro: false \}\)/);
  assert.match(profile, /PrimePro\.status\(\)/);
});

test("Premium interface uses one consistent PRIME CBT Premium identity", () => {
  const home = readFileSync(new URL("../home.html", import.meta.url), "utf8");
  const popup = readFileSync(new URL("../prime-pro-popup.js", import.meta.url), "utf8");
  const quota = readFileSync(new URL("../quota.js", import.meta.url), "utf8");
  const receipt = readFileSync(new URL("../pro.js", import.meta.url), "utf8");
  assert.ok(home.includes('id="primeGoProEntry" hidden>✦ PRIME CBT Premium</button>'));
  assert.doesNotMatch(home, /PRIME CBT Pro · Go Pro/);
  assert.match(proUi, /title = 'PRIME CBT Premium';/);
  assert.match(proUi, /title = 'PRIME CBT Premium is active';/);
  assert.match(proUi, /title = 'PRIME CBT Premium is coming soon';/);
  assert.match(popup, /window\.location\.assign\('\/premium\.html'\)/);
  assert.match(quota, /PRIME CBT Premium includes:/);
  assert.match(receipt, /Open PRIME CBT Premium/);
});

test("Premium dropdown entry has neutral interaction styling with no green active state", () => {
  const home = readFileSync(new URL("../home.html", import.meta.url), "utf8") + "\\n" + homeCss;
  assert.match(home, /#primeGoProEntry:active/);
  assert.match(home, /#primeGoProEntry:hover/);
  assert.match(home, /#primeGoProEntry:focus-visible/);
  assert.match(home, /background:transparent!important/);
  assert.match(home, /box-shadow:none!important/);
});

test("Home Premium popup remains a one-time introduction and sends its CTA to the dedicated page", () => {
  const popup = readFileSync(new URL("../prime-pro-popup.js", import.meta.url), "utf8");
  const ui = readFileSync(new URL("../pro-ui.js", import.meta.url), "utf8");
  assert.match(popup, /localStorage\.getItem\(popupKey\) === '1'/);
  assert.match(popup, /if \(introSeen\) return/);
  assert.match(popup, /localStorage\.setItem\(popupKey, '1'\)/);
  assert.match(popup, /window\.PrimePro\.openIntro\(\)/);
  assert.match(ui, /async function openIntro\(\)/);
  assert.match(ui, /Meet PRIME CBT Premium/);
  assert.match(ui, /id="primeIntroExplore"/);
  assert.match(ui, /window\.location\.assign\('\/premium\.html'\)/);
  assert.match(ui, /id="primeIntroDismiss"/);
  assert.match(ui, /function autoIntro\(\)[\s\S]*?openIntro\(\)/);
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
  assert.match(page, /if\(role==='student'\)\{[\s\S]*?window\.location\.replace\('home\.html'\)/);
  assert.match(page, /role!=='admin'&&role!=='super_admin'&&role!=='owner'/);
});

test("student Profile contains no Premium or plan shortcut", () => {
  const profile = readFileSync(new URL("../profile.html", import.meta.url), "utf8");
  assert.doesNotMatch(profile, /planShortcut|My Plan|PrimePro\.init/);
  assert.match(profile, /href="practice-history\.html"/);
});

test("student Home has no Premium dropdown entry or Premium popup loader", () => {
  const home = readFileSync(new URL("../home.html", import.meta.url), "utf8");
  assert.doesNotMatch(home, /primeGoProEntry|prime-pro-popup\.js|PRIME CBT Premium/);
});
