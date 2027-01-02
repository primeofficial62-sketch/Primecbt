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
page.on("pageerror", error => errors.push(String(error)));
let failure = null;
let skipped = false;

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
  if (errors.length) throw new Error("Uncaught admin browser exceptions: " + errors.join(" | "));

  lines.push("- Result: PASS");
  lines.push("- Dedicated admin sign-in (" + loginMode + "), server session creation, admin panel rendering, and session persistence after reload passed.");
  lines.push("- Test scope is read-only: no student records, payments, subscriptions, entitlements, settings, or admin data were changed.");
  if (process.env.GITHUB_OUTPUT) fs.appendFileSync(process.env.GITHUB_OUTPUT, "result=passed\n");
  console.log(JSON.stringify({ result: "PASS", panelLoaded: true, sessionReload: true, pageErrors: errors }));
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
