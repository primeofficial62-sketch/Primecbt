import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";

const root = process.cwd();
const ignored = new Set([".git", "node_modules", ".wrangler", "public", ".next", "dist", "coverage"]);
const sourceFiles = [];
function walk(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      if (!ignored.has(entry.name)) walk(path.join(dir, entry.name));
      continue;
    }
    if (/\.(?:js|mjs|cjs)$/i.test(entry.name)) sourceFiles.push(path.join(dir, entry.name));
  }
}
walk(root);

const failures = [];
for (const file of sourceFiles) {
  const result = spawnSync(process.execPath, ["--check", file], { encoding: "utf8" });
  if (result.status !== 0) {
    failures.push({ file: path.relative(root, file), output: (result.stderr || result.stdout || "Syntax check failed").trim() });
  }
}

const htmlFiles = [];
function walkHtml(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      if (!ignored.has(entry.name)) walkHtml(path.join(dir, entry.name));
    } else if (/\.html?$/i.test(entry.name)) htmlFiles.push(path.join(dir, entry.name));
  }
}
walkHtml(root);
let inlineCount = 0;
for (const file of htmlFiles) {
  const html = fs.readFileSync(file, "utf8");
  const re = /<script\b([^>]*)>([\s\S]*?)<\/script\s*>/gi;
  let match;
  let index = 0;
  while ((match = re.exec(html))) {
    const attrs = match[1] || "";
    if (/\bsrc\s*=/.test(attrs)) continue;
    const type = (attrs.match(/\btype\s*=\s*["']([^"']+)["']/i) || [])[1] || "text/javascript";
    if (!/^(?:text|application)\/(?:javascript|ecmascript|x-javascript)$/i.test(type) && type !== "module") continue;
    const code = match[2];
    if (!code.trim()) continue;
    inlineCount++;
    const tmp = path.join(os.tmpdir(), `prime-guardian-inline-${process.pid}-${inlineCount}.js`);
    fs.writeFileSync(tmp, code);
    const result = spawnSync(process.execPath, ["--check", tmp], { encoding: "utf8" });
    fs.rmSync(tmp, { force: true });
    if (result.status !== 0) {
      failures.push({
        file: path.relative(root, file) + ` (inline script ${index + 1})`,
        output: (result.stderr || result.stdout || "Inline JavaScript syntax check failed").trim()
      });
    }
    index++;
  }
}

const lines = [
  "",
  "## Repository JavaScript syntax audit",
  "",
  `- External JS/MJS/CJS files checked: ${sourceFiles.length}`,
  `- Inline HTML scripts checked: ${inlineCount}`,
  `- Syntax failures: ${failures.length}`,
  "",
  ...(failures.length ? failures.flatMap(f => [`### ${f.file}`, "```text", f.output, "```", ""]) : ["All scanned JavaScript parsed successfully."])
];
if (fs.existsSync("guardian-report.md")) fs.appendFileSync("guardian-report.md", lines.join("\n") + "\n");
for (const failure of failures) console.error(failure.file + "\n" + failure.output);
if (failures.length) process.exitCode = 1;
