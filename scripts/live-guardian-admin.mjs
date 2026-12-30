import fs from "node:fs";
import { chromium } from "playwright";

const email = process.env.GUARDIAN_ADMIN_EMAIL || "";
const pin = process.env.GUARDIAN_ADMIN_PIN || "";
const base = process.env.GUARDIAN_BROWSER_BASE_URL || "https://prime-cbt.name.ng";
const lines = ["", "## Authenticated admin smoke test", ""];

function setResult(value) {
  if (process.env.GITHUB_OUTPUT) {
    fs.appendFileSync(process.env.GITHUB_OUTPUT, "result=" + value + "\n");
  }
}

if (!email || !pin) {
  lines.push("SKIPPED — configure GUARDIAN_ADMIN_EMAIL and GUARDIAN_ADMIN_PIN as GitHub Actions secrets for a dedicated least-privilege sub-admin account. No admin login was attempted.");
  fs.appendFileSync("guardian-report.md", lines.join("\n") + "\n");
  console.log("Admin authenticated test skipped: dedicated sub-admin credentials are not configured.");
  setResult("skipped");
  process.exit(0);
}

const browser = await chromium.launch({ headless: true });
const context = await browser.newContext();
const page = await context.newPage();
const errors = [];
const loginResponses = [];
page.on("pageerror", error => errors.push(String(error)));
page.on("response", async response => {
  try {
    const request = response.request();
    if (request.method() !== "POST" || !String(request.postData() || "").includes('"action":"subadmin_login"')) return;
    let message = "";
    try {
      const body = await response.json();
      message = String(body.error || body.message || "");
    } catch {}
    loginResponses.push({ status: response.status(), message });
  } catch {}
});

let failure = null;

try {
  await page.goto(new URL("/admin/admin.html", base).toString(), {
    waitUntil: "domcontentloaded",
    timeout: 30000
  });
  await page.locator("#subLoginOpen").waitFor({ state: "visible", timeout: 20000 });
  await page.locator("#subLoginOpen").click();
  await page.locator("#subLoginEmail").fill(email);
  await page.locator("#subLoginPin").fill(pin);

  const loginResponse = page.waitForResponse(response => {
    const request = response.request();
    return request.method() === "POST" && String(request.postData() || "").includes('"action":"subadmin_login"');
  }, { timeout: 25000 }).catch(() => null);

  await page.locator("#subLoginBtn").click();
  const response = await loginResponse;

  if (response) {
    let body = {};
    try { body = await response.json(); } catch {}
    if (!response.ok()) {
      throw new Error("Sub-admin login endpoint returned HTTP " + response.status() + (body.error ? ": " + String(body.error) : "."));
    }
  }

  await page.waitForFunction(() => {
    const app = document.querySelector("#app");
    const lock = document.querySelector("#lock");
    return Boolean(app && !app.hidden && lock && lock.hidden);
  }, null, { timeout: 20000 }).catch(async () => {
    const status = (await page.locator("#lockSub").textContent().catch(() => "") || "").trim();
    const loginStatus = loginResponses.length
      ? " Login endpoint: HTTP " + loginResponses[loginResponses.length - 1].status + (loginResponses[loginResponses.length - 1].message ? " — " + loginResponses[loginResponses.length - 1].message : ".")
      : " No sub-admin login response was observed.";
    throw new Error("Admin panel did not unlock." + (status ? " Admin screen: " + status : "") + loginStatus);
  });

  const initialTitle = (await page.locator("#pageTitle").textContent().catch(() => "") || "").trim();
  if (!initialTitle) throw new Error("Admin panel opened without a visible page title.");

  // Reload verifies that the server-issued admin session cookie persists.
  await page.reload({ waitUntil: "domcontentloaded", timeout: 30000 });
  await page.waitForFunction(() => {
    const app = document.querySelector("#app");
    const lock = document.querySelector("#lock");
    return Boolean(app && !app.hidden && lock && lock.hidden);
  }, null, { timeout: 20000 }).catch(async () => {
    const status = (await page.locator("#lockSub").textContent().catch(() => "") || "").trim();
    throw new Error("Admin session did not restore the panel after reload." + (status ? " Admin screen: " + status : ""));
  });

  const finalTitle = (await page.locator("#pageTitle").textContent().catch(() => "") || "").trim();
  if (!finalTitle) throw new Error("Admin session did not restore a usable panel after reload.");
  if (errors.length) throw new Error("Uncaught admin browser exceptions: " + errors.join(" | "));

  lines.push("- Result: PASS");
  lines.push("- Dedicated least-privilege sub-admin sign-in, server session creation, admin panel rendering, and session persistence after reload passed.");
  lines.push("- Test scope is read-only: no student records, payments, subscriptions, entitlements, settings, or admin data were changed.");
  setResult("passed");
  console.log(JSON.stringify({ result: "PASS", panelLoaded: true, sessionReload: true, pageErrors: errors }));
} catch (error) {
  failure = String(error);
  lines.push("- Result: FAIL");
  lines.push("- Failure: " + failure);
  lines.push("- Uncaught browser exceptions: " + errors.join(" | "));
  setResult("failed");
  console.error("Authenticated admin test failed:", failure);
} finally {
  await browser.close();
  fs.appendFileSync("guardian-report.md", lines.join("\n") + "\n");
}
if (failure) process.exitCode = 1;
