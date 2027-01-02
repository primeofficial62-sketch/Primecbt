import fs from "node:fs";
import { chromium } from "playwright";

const email = process.env.GUARDIAN_STUDENT_EMAIL || "";
const password = process.env.GUARDIAN_STUDENT_PASSWORD || "";
const base = process.env.GUARDIAN_BROWSER_BASE_URL || "https://prime-cbt.name.ng";
const lines = ["", "## Authenticated student smoke test", ""];
class VerificationRequired extends Error {}
if (!email || !password) {
  lines.push("SKIPPED — configure GUARDIAN_STUDENT_EMAIL and GUARDIAN_STUDENT_PASSWORD as GitHub Actions secrets for a dedicated, non-production test student. No login was attempted.");
  fs.appendFileSync("guardian-report.md", lines.join("\n") + "\n");
  if (process.env.GITHUB_OUTPUT) fs.appendFileSync(process.env.GITHUB_OUTPUT, "result=skipped\n");
  console.log("Student authenticated test skipped: dedicated test credentials are not configured.");
  process.exit(0);
}

const browser = await chromium.launch({ headless: true });
const context = await browser.newContext();
const page = await context.newPage();
const errors = [];
page.on("pageerror", error => errors.push(String(error)));
let failure = null;
try {
  await page.goto(new URL("/login", base).toString(), { waitUntil: "domcontentloaded", timeout: 30000 });
  await page.locator("#loginEmail").fill(email);
  await page.locator("#loginPw").fill(password);
  await page.locator("#loginBtn").click();
  await page.waitForFunction(() => {
    const stillOnLogin = /\/login(?:\.html)?(?:[?#]|$)/i.test(location.pathname + location.search);
    const toast = (document.querySelector("#toastContainer")?.textContent || "").trim();
    const visibleFieldError = [...document.querySelectorAll(".field-error")].some(node => {
      const style = getComputedStyle(node);
      return style.display !== "none" && style.visibility !== "hidden" && Boolean((node.textContent || "").trim());
    });
    return !stillOnLogin || Boolean(toast) || visibleFieldError;
  }, null, { timeout: 25000 });
  const afterLogin = page.url();
  if (/\/login(?:\.html)?(?:[?#]|$)/i.test(new URL(afterLogin).pathname)) {
    const toast = (await page.locator("#toastContainer").textContent().catch(() => "") || "").trim();
    const fieldErrors = await page.locator(".field-error:visible").allTextContents().catch(() => []);
    if (/verification code sent|check your inbox|verify your email|email verification|enter the latest code|resend only if you no longer have it/i.test(toast)) {
      throw new VerificationRequired(toast);
    }
    throw new Error("Student sign-in did not complete: " + (toast || fieldErrors.join(" | ") || "still on the login page."));
  }
  const readPersistedSession = async () => page.evaluate((expectedEmail) => {
    const raw = window.localStorage.getItem("sb-ndwoatgzmrsvedvgbrpe-auth-token");
    if (!raw) return { present: false, accountMatches: false };
    try {
      const session = JSON.parse(raw);
      return {
        present: Boolean(session.access_token && session.refresh_token),
        accountMatches: String(session.user && session.user.email || "").toLowerCase() === String(expectedEmail).toLowerCase()
      };
    } catch {
      return { present: false, accountMatches: false };
    }
  }, email);
  const sessionBeforeReload = await readPersistedSession();
  if (!sessionBeforeReload.present || !sessionBeforeReload.accountMatches) {
    throw new Error("A persisted current Supabase Auth session for the dedicated Guardian student was not found after login.");
  }
  await page.reload({ waitUntil: "domcontentloaded", timeout: 30000 });
  await page.waitForTimeout(1500);
  if (/\/login(?:\.html)?(?:[?#]|$)/i.test(new URL(page.url()).pathname)) throw new Error("Student session did not survive a page reload.");
  const sessionAfterReload = await readPersistedSession();
  if (!sessionAfterReload.present || !sessionAfterReload.accountMatches) {
    throw new Error("The dedicated Guardian student's current Supabase Auth session did not persist after reload.");
  }
  const d1ProfileCheck = await page.evaluate(async (expectedEmail) => {
    const raw = window.localStorage.getItem("sb-ndwoatgzmrsvedvgbrpe-auth-token");
    if (!raw) return { ok: false, reason: "No current Auth session was available for the D1 profile read." };
    let session;
    try { session = JSON.parse(raw); } catch { return { ok: false, reason: "The current Auth session could not be parsed." }; }
    if (!session.access_token || String(session.user?.email || "").toLowerCase() !== String(expectedEmail).toLowerCase()) {
      return { ok: false, reason: "The current Auth session did not match the dedicated test student." };
    }
    const response = await fetch("/api/student-profile", {
      method: "GET",
      headers: { Authorization: "Bearer " + session.access_token, Accept: "application/json" },
      cache: "no-store"
    });
    const body = await response.json().catch(() => ({}));
    return {
      ok: response.ok && body.source === "d1" && Boolean(body.profile),
      status: response.status,
      source: body.source || null,
      profilePresent: Boolean(body.profile),
      error: body.error || null
    };
  }, email);
  if (!d1ProfileCheck.ok) {
    throw new Error("Authenticated student profile did not verify against D1: " + JSON.stringify(d1ProfileCheck));
  }
  const journey = [];
  for (const path of ["/home", "/practice", "/materials"]) {
    const response = await page.goto(new URL(path, base).toString(), { waitUntil: "domcontentloaded", timeout: 30000 });
    const finalPath = new URL(page.url()).pathname;
    const ok = Boolean(response && response.status() < 400) && !/\/login(?:\.html)?$/i.test(finalPath);
    journey.push({ path, status: response?.status() || 0, finalPath, ok });
    if (!ok) throw new Error("Authenticated student route failed: " + path + " (HTTP " + (response?.status() || 0) + ", final " + finalPath + ")");
  }
  lines.push("- Result: PASS");
  lines.push("- Authenticated GET /api/student-profile returned source=d1 with a profile row.");
  lines.push("- Login, persisted Supabase session for the dedicated test account, session persistence after reload, and Home / Practice / Materials route access passed.");
  lines.push("- Routes: " + journey.map(x => x.path + " (" + x.status + ")").join(", "));
  if (process.env.GITHUB_OUTPUT) fs.appendFileSync(process.env.GITHUB_OUTPUT, "result=passed\n");
  console.log(JSON.stringify({ result: "PASS", d1ProfileCheck, journey, pageErrors: errors }));
  if (errors.length) throw new Error("Uncaught browser exceptions during student session: " + errors.join(" | "));
} catch (error) {
  if (error instanceof VerificationRequired) {
    lines.push("- Result: VERIFICATION REQUIRED");
    lines.push("- The test account was correctly challenged for email verification. The smoke test stopped at the OTP challenge and did not bypass verification or claim an authenticated session.");
    lines.push("- Challenge: " + String(error.message));
    if (errors.length) lines.push("- Browser exceptions before challenge: " + errors.join(" | "));
    if (process.env.GITHUB_OUTPUT) fs.appendFileSync(process.env.GITHUB_OUTPUT, "result=verification_required\n");
    console.log("Authenticated student test reached the expected email-verification challenge.");
  } else {
    failure = String(error);
    lines.push("- Result: FAIL");
    lines.push("- Failure: " + failure);
    lines.push("- Uncaught browser exceptions: " + errors.join(" | "));
    if (process.env.GITHUB_OUTPUT) fs.appendFileSync(process.env.GITHUB_OUTPUT, "result=failed\n");
    console.error("Authenticated student test failed:", failure);
  }
} finally {
  await browser.close();
  fs.appendFileSync("guardian-report.md", lines.join("\n") + "\n");
}
if (failure) process.exitCode = 1;
