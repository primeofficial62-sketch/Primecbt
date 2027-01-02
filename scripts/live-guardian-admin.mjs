import fs from "node:fs";
import { chromium } from "playwright";

const email = process.env.GUARDIAN_ADMIN_EMAIL || "";
const pin = process.env.GUARDIAN_ADMIN_PIN || "";
const mainPin = process.env.GUARDIAN_MAIN_ADMIN_PIN || "";
const base = process.env.GUARDIAN_BROWSER_BASE_URL || "https://prime-cbt.name.ng";
const lines = ["", "## Authenticated admin smoke test", ""];

if ((!email || !pin) && !mainPin) {
  lines.push("SKIPPED — configure GUARDIAN_MAIN_ADMIN_PIN for the main-admin PIN flow, or GUARDIAN_ADMIN_EMAIL and GUARDIAN_ADMIN_PIN for a dedicated least-privilege sub-admin. No admin login was attempted.");
  fs.appendFileSync("guardian-report.md", lines.join("\n") + "\n");
  console.log("Admin authenticated test skipped: dedicated sub-admin credentials are not configured.");
  if (process.env.GITHUB_OUTPUT) fs.appendFileSync(process.env.GITHUB_OUTPUT, "result=skipped\n");
  process.exit(0);
}

const browser = await chromium.launch({ headless: true });
const context = await browser.newContext();
const page = await context.newPage();
const errors = [];
const adminApiFailures = [];
page.on("pageerror", error => errors.push(String(error)));
page.on("response", async response => {
  try {
    const url = new URL(response.url());
    if (url.pathname !== "/api/admin" || response.status() < 400) return;
    const request = response.request();
    const payload = request.postDataJSON() || {};
    const body = await response.json().catch(() => ({}));
    adminApiFailures.push({
      action: String(payload.action || url.searchParams.get("action") || "unknown"),
      status: response.status(),
      error: String(body.error || body.message || body.details || "Admin API request failed").slice(0, 300)
    });
  } catch {}
});
let failure = null;
let skipped = false;

// Admin navigation is a read-only in-page action. Use a DOM click after scrolling
// the target into view so mobile/desktop viewport geometry cannot block the audit.
const clickAdminNav = async locator => locator.evaluate(node => {
  node.scrollIntoView({ block: "center", inline: "nearest" });
  node.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, view: window }));
});

try {
  await page.goto(new URL("/admin/admin.html", base).toString(), {
    waitUntil: "domcontentloaded",
    timeout: 30000
  });
  let loginMode = "main";
  const initialLockMessage = (await page.locator("#lockSub").textContent().catch(() => "") || "").trim();
  if (mainPin) {
    await page.locator("#pinIn").waitFor({ state: "visible", timeout: 20000 });
    await page.locator("#pinIn").fill(mainPin);
  } else {
    loginMode = "sub-admin";
    await page.locator("#subLoginOpen").waitFor({ state: "visible", timeout: 20000 });
    await page.locator("#subLoginOpen").click();
    await page.locator("#subLoginEmail").fill(email);
    await page.locator("#subLoginPin").fill(pin);
    await page.locator("#subLoginBtn").click();
  }

  await page.waitForFunction((initialMessage) => {
    const app = document.querySelector("#app");
    const lock = document.querySelector("#lock");
    const message = (document.querySelector("#lockSub")?.textContent || "").trim();
    const ready = Boolean(app && !app.hidden && lock && lock.hidden);
    return ready || Boolean(message && message !== initialMessage);
  }, initialLockMessage, { timeout: 25000 });

  const panelReady = await page.evaluate(() => {
    const app = document.querySelector("#app");
    const lock = document.querySelector("#lock");
    return Boolean(app && !app.hidden && lock && lock.hidden);
  });
  if (!panelReady) {
    const message = (await page.locator("#lockSub").textContent().catch(() => "") || "").trim();
    throw new Error("Admin sign-in was rejected: " + (message || "the admin panel did not open."));
  }

  const initialTitle = (await page.locator("#pageTitle").textContent().catch(() => "") || "").trim();
  if (!initialTitle) throw new Error("Admin panel opened without a visible page title.");

  // Reload verifies that the server-issued admin session cookie persists.
  await page.reload({ waitUntil: "domcontentloaded", timeout: 30000 });
  await page.waitForFunction(() => {
    const app = document.querySelector("#app");
    const lock = document.querySelector("#lock");
    return Boolean(app && !app.hidden && lock && lock.hidden);
  }, null, { timeout: 20000 });

  const finalTitle = (await page.locator("#pageTitle").textContent().catch(() => "") || "").trim();
  if (!finalTitle) throw new Error("Admin session did not restore a usable panel after reload.");

  // Read-only section sweep: visit every top-level admin section in menu order.
  // No Add/Edit/Delete/Publish/Payment buttons are activated by this test.
  const sectionIds = await page.locator("[data-nav]").evaluateAll(nodes => [...new Set(nodes.map(node => node.getAttribute("data-nav")).filter(Boolean))]);
  const sectionResults = [];
  for (const sectionId of sectionIds) {
    const apiFailureStart = adminApiFailures.length;
    const nav = page.locator('[data-nav="' + sectionId.replace(/"/g, '\\"') + '"]').first();
    await clickAdminNav(nav);
    await page.waitForFunction(id => document.querySelector("#pageTitle")?.textContent?.trim() === (document.querySelector('[data-nav="' + id + '"]')?.textContent || "").trim(), sectionId, { timeout: 12000 }).catch(() => {});
    await page.waitForTimeout(900);
    const result = await page.evaluate(() => {
      const view = document.querySelector("#view");
      const text = (view?.innerText || "").replace(/\\s+/g, " ").trim();
      return { hasContent: Boolean(text), text: text.slice(0, 700) };
    });
    const missingAdapter = /no D1 adapter yet|database operation has no D1 adapter/i.test(result.text);
    const explicitError = /Could not load|failed to load|temporarily unavailable|Something went wrong|Unable to load/i.test(result.text);
    sectionResults.push({ id: sectionId, hasContent: result.hasContent, missingAdapter, explicitError, preview: result.text.slice(0, 180), apiFailures: adminApiFailures.slice(apiFailureStart) });
  }
  await clickAdminNav(page.locator('[data-nav="dashboard"]').first()).catch(() => {});
  await page.waitForTimeout(500);
  if (errors.length) throw new Error("Uncaught admin browser exceptions: " + errors.join(" | "));
  const sectionFailures = sectionResults.filter(item => !item.hasContent || item.missingAdapter || item.explicitError);

  lines.push("- Result: " + (sectionFailures.length ? "PARTIAL" : "PASS"));
  lines.push("- Dedicated admin sign-in (" + loginMode + "), server session creation, panel rendering, and session persistence after reload passed.");
  lines.push("- Read-only top-level section sweep: " + sectionResults.length + " sections visited; " + (sectionResults.length - sectionFailures.length) + " rendered without an obvious error; " + sectionFailures.length + " require review.");
  for (const item of sectionFailures) lines.push("- Section issue [" + item.id + "]: " + (item.preview || "No content rendered."));
  lines.push("- Test scope is read-only: no student records, payments, subscriptions, entitlements, settings, or admin data were changed.");
  if (process.env.GITHUB_OUTPUT) fs.appendFileSync(process.env.GITHUB_OUTPUT, "result=" + (sectionFailures.length ? "partial" : "passed") + "\\n");
  console.log(JSON.stringify({ result: sectionFailures.length ? "PARTIAL" : "PASS", panelLoaded: true, sessionReload: true, sectionsVisited: sectionResults.length, sectionFailures, adminApiFailures, pageErrors: errors }));
} catch (error) {
  failure = String(error);
  if (/This account does not have active sub-admin access/i.test(failure)) {
    skipped = true;
    lines.push("- Result: SKIPPED");
    lines.push("- Reason: the configured Guardian identity is not provisioned as an active least-privilege sub-admin.");
    if (process.env.GITHUB_OUTPUT) fs.appendFileSync(process.env.GITHUB_OUTPUT, "result=skipped\n");
    console.log("Admin authenticated test skipped: configured account has no active sub-admin access.");
  } else {
    lines.push("- Result: FAIL");
    lines.push("- Failure: " + failure);
    lines.push("- Uncaught browser exceptions: " + errors.join(" | "));
    if (process.env.GITHUB_OUTPUT) fs.appendFileSync(process.env.GITHUB_OUTPUT, "result=failed\n");
    console.error("Authenticated admin test failed:", failure);
  }
} finally {
  await browser.close();
  fs.appendFileSync("guardian-report.md", lines.join("\n") + "\n");
}
if (failure && !skipped) process.exitCode = 1;
