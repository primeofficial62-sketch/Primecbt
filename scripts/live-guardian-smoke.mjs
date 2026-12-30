import fs from "node:fs";

const bases = (process.env.GUARDIAN_BASE_URLS || "https://prime-cbt.name.ng")
  .split(",").map((x) => x.trim()).filter(Boolean);

const routes = [
  "/", "/home", "/home.html", "/login", "/login.html", "/signup",
  "/practice.html", "/materials.html", "/community.html", "/profile.html",
  "/premium.html", "/pdf-reader.html", "/ai-learning-tools",
  "/ai-learning-tools.html", "/results.html", "/admin/admin.html",
  "/refer-a-friend.html", "/my-checkins.html", "/year-in-review.html",
  "/offline", "/sw.js", "/manifest.webmanifest", "/prime-auth.js",
  "/nav.css", "/community.css", "/prime-unified-theme.css"
];

const failures = [];
const rows = [];
for (const base of bases) {
  for (const path of routes) {
    const url = new URL(path, base).toString();
    const started = Date.now();
    try {
      const response = await fetch(url, {
        redirect: "follow",
        signal: AbortSignal.timeout(20000),
        headers: {
          "user-agent": "PRIME-CBT-LIVE-GUARDIAN/1.0",
          "cache-control": "no-cache"
        }
      });
      const elapsed = Date.now() - started;
      const contentType = response.headers.get("content-type") || "";
      const body = await response.text();
      const ok = response.status >= 200 && response.status < 400;
      const row = { base, path, status: response.status, elapsed_ms: elapsed, content_type: contentType, bytes: Buffer.byteLength(body), ok };
      rows.push(row);
      console.log(`${ok ? "PASS" : "FAIL"} ${response.status} ${elapsed}ms ${url}`);
      if (!ok) failures.push(row);
    } catch (error) {
      const row = { base, path, status: "NETWORK_ERROR", elapsed_ms: Date.now() - started, error: String(error), ok: false };
      rows.push(row);
      failures.push(row);
      console.error(`FAIL NETWORK_ERROR ${url}: ${error}`);
    }
  }
}

const now = new Date().toISOString();
const lines = [
  "# PRIME CBT LIVE GUARDIAN — Audit Report",
  "",
  `- Completed: ${now}`,
  `- Targets: ${bases.join(", ")}`,
  `- Routes checked: ${rows.length}`,
  `- Passed: ${rows.length - failures.length}`,
  `- Failed: ${failures.length}`,
  "",
  "## Results",
  "",
  "| Target | Route | Status | Duration | Result |",
  "|---|---|---:|---:|---|",
  ...rows.map(r => `| ${r.base} | ${r.path} | ${r.status} | ${r.elapsed_ms} ms | ${r.ok ? "PASS" : "FAIL"} |`),
  "",
  "## Scope and limitations",
  "",
  "This first monitoring layer checks unauthenticated HTTP availability of selected public pages and assets. It does not yet exercise authenticated student/admin journeys, inspect browser console errors, validate database contents, or perform AI-driven code repairs. Those require dedicated browser tests, isolated test accounts, scoped observability credentials, and a separately reviewed remediation agent.",
  "",
  "## Failures",
  "",
  ...(failures.length ? failures.map(r => `- ${r.base}${r.path}: ${r.status} (${r.error || "HTTP failure"})`) : ["No HTTP availability failures detected."])
];
fs.writeFileSync("guardian-report.md", lines.join("\n") + "\n");
if (failures.length) process.exitCode = 1;
