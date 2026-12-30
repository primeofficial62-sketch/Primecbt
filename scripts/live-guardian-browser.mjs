import fs from "node:fs";
import { chromium } from "playwright";

const base = process.env.GUARDIAN_BROWSER_BASE_URL || "https://prime-cbt.name.ng";
const paths = [
  "/", "/login", "/home.html", "/practice.html", "/materials.html",
  "/community.html", "/profile.html", "/premium.html", "/pdf-reader.html",
  "/admin/admin.html"
];
const browser = await chromium.launch({ headless: true });
const results = [];
try {
  for (const path of paths) {
    const page = await browser.newPage();
    const errors = [];
    const consoleErrors = [];
    const failedRequests = [];
    page.on("pageerror", error => errors.push({ message: String(error), stack: error.stack || "" }));
    page.on("console", message => {
      if (message.type() === "error") consoleErrors.push(message.text());
    });
    page.on("requestfailed", request => {
      try {
        if (new URL(request.url()).origin === new URL(base).origin) {
          failedRequests.push({ url: request.url(), error: request.failure()?.errorText || "request failed" });
        }
      } catch {}
    });
    let status = 0;
    let navigationError = null;
    const started = Date.now();
    try {
      const response = await page.goto(new URL(path, base).toString(), {
        waitUntil: "domcontentloaded",
        timeout: 30000
      });
      status = response?.status() || 0;
      await page.waitForTimeout(1200);
    } catch (error) {
      navigationError = String(error);
    }
    const row = {
      path, status, duration_ms: Date.now() - started,
      final_url: page.url(), title: await page.title().catch(() => ""),
      page_errors: errors, console_errors: consoleErrors,
      failed_first_party_requests: failedRequests,
      navigation_error: navigationError
    };
    results.push(row);
    console.log(JSON.stringify(row));
    await page.close();
  }
} finally {
  await browser.close();
}

const failures = results.filter(r =>
  r.status < 200 || r.status >= 400 || r.navigation_error || r.page_errors.length
);
const lines = [
  "",
  "## Browser diagnostics (unauthenticated Chromium)",
  "",
  `- Target: ${base}`,
  `- Pages inspected: ${results.length}`,
  `- Hard failures: ${failures.length}`,
  "",
  "| Route | HTTP | Time | JS exceptions | Console errors | First-party request failures |",
  "|---|---:|---:|---:|---:|---:|",
  ...results.map(r => `| ${r.path} | ${r.status || "navigation error"} | ${r.duration_ms} ms | ${r.page_errors.length} | ${r.console_errors.length} | ${r.failed_first_party_requests.length} |`),
  "",
  "### Browser findings",
  "",
  ...results.flatMap(r => [
    `#### ${r.path}`,
    `- Final URL: ${r.final_url}`,
    ...(r.navigation_error ? [`- Navigation: ${r.navigation_error}`] : []),
    ...r.page_errors.map(e => `- Uncaught JavaScript exception: ${e.message}\\n  Stack: ${e.stack}`),
    ...r.console_errors.slice(0, 10).map(e => `- Console error: ${e}`),
    ...r.failed_first_party_requests.filter(e => e.error !== "net::ERR_ABORTED").map(e => `- First-party request failed: ${e.url} — ${e.error}`),
    ...(r.page_errors.length || r.console_errors.length || r.failed_first_party_requests.length ? [] : ["- No browser errors recorded."]),
    ""
  ]),
  "Browser scope: unauthenticated page loads only. This does not validate logged-in student/admin journeys or mutate production data."
];
fs.appendFileSync("guardian-report.md", lines.join("\n") + "\n");
if (failures.length) process.exitCode = 1;
