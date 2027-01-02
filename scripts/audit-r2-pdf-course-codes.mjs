import { createRequire } from "node:module";
import { mkdir, writeFile, mkdtemp, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
const execFileAsync = promisify(execFile);
const require = createRequire(import.meta.url);

const accountId = process.env.CLOUDFLARE_ACCOUNT_ID;
const apiToken = process.env.CLOUDFLARE_API_TOKEN;
for (const [name, value] of Object.entries({ accountId, apiToken })) if (!value) throw new Error(`Missing ${name}`);
const pdfParse = require("pdf-parse");
const base = `https://api.cloudflare.com/client/v4/accounts/${accountId}/r2/buckets/prime-cbt-pdfs/objects`;

async function listObjects() {
  let cursor = "";
  const objects = [];
  do {
    const url = new URL(base);
    url.searchParams.set("per_page", "1000");
    url.searchParams.set("prefix", "course-materials/");
    if (cursor) url.searchParams.set("cursor", cursor);
    const response = await fetch(url, { headers: { Authorization: `Bearer ${apiToken}` } });
    const payload = await response.json();
    if (!response.ok || payload.success !== true) throw new Error(`R2 list failed: ${JSON.stringify(payload.errors || [])}`);
    objects.push(...(payload.result || []));
    cursor = payload.result_info?.is_truncated ? (payload.result_info?.cursor || "") : "";
    if (payload.result_info?.is_truncated && !cursor) throw new Error("R2 listing truncated without a cursor.");
  } while (cursor);
  return objects;
}

const codePattern = /(?<![A-Z0-9])[A-Z]{2,4}[-_ ]?\d{3}(?![A-Z0-9]|\.\d)/g;
const filenameCodePattern = /(?<![A-Z0-9])[A-Z]{2,4}[-_ ]?\d{3}(?=$|[._ -]|PPT|PDF|MOD|MODULE|PART|NOTES?|LECTURE|SUMMARY|PAST|QUESTIONS?)/g;
const nonCoursePrefixes = new Set(["OF","TO","IN","ON","FOR","AND","THE","WITH","FROM","ALL","MAY","BUT","NOT","HAS","CAN","WAS","ARE","HOW","WHO","WHY","USE","ONE","TWO","TEN","SIX","NEW","OLD","GET","SET","ANY","OUT","PER","DAY","JAN","FEB","MAR","APR","JUN","JUL","AUG","SEP","OCT","NOV","DEC"]);
const isCourseCode = value => !nonCoursePrefixes.has(String(value || "").toUpperCase().match(/^[A-Z]+/)?.[0] || "");
const normalize = value => value.replace(/[-_ ]/g, "").toUpperCase();
const onlyKey = String(process.env.R2_ONLY_KEY || "").trim();
const objects = (await listObjects()).filter(object => !onlyKey || String(object.key || "") === onlyKey);
if (onlyKey && objects.length !== 1) throw new Error("R2_ONLY_KEY did not resolve to exactly one object: " + onlyKey);
const unique = new Map();
for (const object of objects) {
  if (!String(object.key || "").toLowerCase().endsWith(".pdf")) continue;
  const identity = object.etag || object.key;
  if (!unique.has(identity)) unique.set(identity, object);
}
console.log(`R2_PDF_OBJECTS: ${objects.length}; UNIQUE_PDF_CONTENTS: ${unique.size}`);

const documents = [];
const codeCounts = new Map();
let parsed = 0;
let failed = 0;
for (const object of unique.values()) {
  const key = String(object.key || "");
  const filename = key.split("/").pop();
  try {
    const url = base + "/" + encodeURIComponent(key);
    const response = await fetch(url, {
      headers: { Authorization: `Bearer ${apiToken}` },
      signal: AbortSignal.timeout(120000)
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const buffer = Buffer.from(await response.arrayBuffer());
    // Parse the full document so course codes are not limited to the first three pages.
    const data = await pdfParse(buffer);
    let text = String(data.text || "").toUpperCase();
    let ocrUsed = false;
    // Several student-uploaded PDFs are image scans with no selectable text.
    // OCR only the first four pages of those files for course/department clues.
    if (text.trim().length < 200 && Number(data.numpages || 0) > 0) {
      const tempDir = await mkdtemp(join(tmpdir(), "prime-r2-ocr-"));
      try {
        const pdfPath = join(tempDir, "source.pdf");
        const prefix = join(tempDir, "page");
        await writeFile(pdfPath, buffer);
        const pageLimit = Math.min(Number(data.numpages || 1), onlyKey ? 2 : 4);
        await execFileAsync("pdftoppm", ["-f", "1", "-l", String(pageLimit), "-r", "200", "-gray", "-png", pdfPath, prefix], { timeout: 180000, maxBuffer: 8 * 1024 * 1024 });
        const images = (await readdir(tempDir)).filter(name => /^page-\d+\.png$/i.test(name)).sort((a,b) => Number(a.match(/\d+/)?.[0]||0)-Number(b.match(/\d+/)?.[0]||0));
        const ocrPages = [];
        for (const image of images) {
          for (const psm of ["6", "11"]) {
            const result = await execFileAsync("tesseract", [join(tempDir, image), "stdout", "-l", "eng", "--psm", psm], { timeout: 90000, maxBuffer: 4 * 1024 * 1024 });
            if (result.stdout) ocrPages.push(result.stdout);
          }
        }
        if (ocrPages.join("\n").trim()) {
          text = (text + "\n" + ocrPages.join("\n")).toUpperCase();
          ocrUsed = true;
        }
      } finally {
        await rm(tempDir, { recursive: true, force: true });
      }
    }
    const name = filename.toUpperCase();
    const matches = new Map();
    for (const match of name.matchAll(filenameCodePattern)) {
      if (!isCourseCode(match[0])) continue;
      const code = match[0].replace(/[_ ]/g, "-");
      const key = normalize(code);
      const current = matches.get(key) || { code, filename_match: true, body_occurrences: 0, evidence: [] };
      current.filename_match = true;
      matches.set(key, current);
    }
    for (const match of text.matchAll(codePattern)) {
      if (!isCourseCode(match[0])) continue;
      const code = match[0].replace(/[_ ]/g, "-");
      const key = normalize(code);
      const current = matches.get(key) || { code, filename_match: false, body_occurrences: 0, evidence: [] };
      current.body_occurrences++;
      if (current.evidence.length < 4) {
        const start = Math.max(0, match.index - 100);
        const end = Math.min(text.length, match.index + match[0].length + 100);
        current.evidence.push(text.slice(start, end).replace(/\s+/g, " ").trim());
      }
      matches.set(key, current);
    }
    const candidates = [...matches.values()].sort((a,b) => a.code.localeCompare(b.code));
    for (const item of candidates) {
      const key = normalize(item.code);
      const current = codeCounts.get(key) || { code: item.code, documents: 0, body_occurrences: 0, filename_matches: 0 };
      current.documents++;
      current.body_occurrences += item.body_occurrences;
      if (item.filename_match) current.filename_matches++;
      codeCounts.set(key, current);
    }
    documents.push({
      r2_key: key,
      filename,
      etag: object.etag || null,
      size_bytes: Number(object.size || 0),
      parsed_pages: Number(data.numpages || 0),
      ocr_used: ocrUsed,
      candidates,
      // Bounded text excerpts are used only to manually classify still-unassigned PDFs.
      text_preview: text.slice(0, 12000)
    });
    parsed++;
  } catch (error) {
    failed++;
    documents.push({ r2_key: key, filename, etag: object.etag || null, size_bytes: Number(object.size || 0), parse_error: error?.message || String(error), candidates: [] });
    console.log("PDF_PARSE_SKIPPED:", filename, error?.message || String(error));
  }
}
const report = {
  generated_at: new Date().toISOString(),
  bucket: "prime-cbt-pdfs",
  source_prefix: "course-materials/",
  object_count: objects.length,
  unique_pdf_count: unique.size,
  parsed_pdf_count: parsed,
  skipped_pdf_count: failed,
  candidate_codes: [...codeCounts.values()].sort((a,b) => a.code.localeCompare(b.code)),
  documents
};
await mkdir("artifacts", { recursive: true });
await writeFile("artifacts/r2-course-code-evidence.json", JSON.stringify(report, null, 2));
console.log(`PDF_PARSE_SUMMARY: parsed=${parsed}; skipped=${failed}`);
console.log("COURSE_CODE_CANDIDATE_COUNT:", report.candidate_codes.length);
console.log("COURSE_CODE_CANDIDATES:", JSON.stringify(report.candidate_codes));
console.log("EVIDENCE_REPORT:", "artifacts/r2-course-code-evidence.json");
