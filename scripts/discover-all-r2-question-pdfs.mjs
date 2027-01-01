import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const pdfParse = require("pdf-parse");

const accountId = process.env.CLOUDFLARE_ACCOUNT_ID;
const apiToken = process.env.CLOUDFLARE_API_TOKEN;
if (!accountId || !apiToken) throw new Error("Missing Cloudflare R2 credentials.");

const endpoint = `https://api.cloudflare.com/client/v4/accounts/${accountId}/r2/buckets/prime-cbt-pdfs/objects`;
async function listAllPdfs() {
  let cursor = "";
  const objects = [];
  do {
    const url = new URL(endpoint);
    url.searchParams.set("per_page", "1000");
    if (cursor) url.searchParams.set("cursor", cursor);
    const response = await fetch(url, { headers: { Authorization: `Bearer ${apiToken}` } });
    const payload = await response.json();
    if (!response.ok || payload.success !== true) throw new Error("R2 list failed: " + JSON.stringify(payload.errors || []));
    objects.push(...(payload.result || []));
    cursor = payload.result_info?.is_truncated ? (payload.result_info?.cursor || "") : "";
    if (payload.result_info?.is_truncated && !cursor) throw new Error("R2 listing truncated without a continuation cursor.");
  } while (cursor);
  return objects.filter(x => String(x.key || "").toLowerCase().endsWith(".pdf"));
}
const clean = s => String(s || "").replace(/\s+/g, " ").trim();
const questionCount = text => {
  const matches = [...text.matchAll(/^\s*(\d{1,3})[.)]\s+\S/gm)].map(x => Number(x[1])).filter(n => n >= 1 && n <= 500);
  return new Set(matches).size;
};
const answerCount = text => {
  const numbered = [...text.matchAll(/^\s*(\d{1,3})[.)]?\s*(?:Answer|Ans)\s*[:.)-]\s*([A-D])/gim)];
  const compact = [...text.matchAll(/(?:^|\s)(\d{1,3})\s*([A-D])(?=\s|$)/g)];
  return Math.max(new Set(numbered.map(x => Number(x[1]))).size, new Set(compact.map(x => Number(x[1]))).size);
};

const objects = await listAllPdfs();
const seen = new Set();
const unique = [];
for (const item of objects) {
  const identity = String(item.etag || item.key);
  if (seen.has(identity)) continue;
  seen.add(identity);
  unique.push(item);
}
const reports = [];
let failed = 0;
for (const item of unique) {
  try {
    const response = await fetch(endpoint + "/" + encodeURIComponent(String(item.key)), {
      headers: { Authorization: `Bearer ${apiToken}` },
      signal: AbortSignal.timeout(120000)
    });
    if (!response.ok) throw new Error("R2 object fetch HTTP " + response.status);
    const parsed = await pdfParse(Buffer.from(await response.arrayBuffer()));
    const raw = String(parsed.text || "").replace(/\r/g, "");
    const q = questionCount(raw);
    const a = answerCount(raw);
    const options = (raw.match(/\([A-D]\)\s*|^\s*[A-D][.)]\s+/gim) || []).length;
    const hasQuestionSignals = q >= 5 || /past questions?|objective questions?|question bank|multiple choice/i.test(raw.slice(0, 12000));
    if (hasQuestionSignals) reports.push({
      key: String(item.key),
      size: Number(item.size || 0),
      pages: parsed.numpages || 0,
      numbered_question_lines: q,
      option_markers: options,
      answer_entries_estimate: a,
      title: clean(String(item.key).split("/").pop()).slice(0, 180)
    });
  } catch (error) {
    failed++;
    reports.push({ key: String(item.key), parse_error: String(error?.message || error).slice(0, 180) });
  }
}
reports.sort((a,b) => (b.numbered_question_lines || 0) - (a.numbered_question_lines || 0));
console.log("R2_BUCKET: prime-cbt-pdfs");
console.log("ALL_PDF_OBJECTS:", objects.length);
console.log("UNIQUE_PDF_CONTENTS_BY_ETAG:", unique.length);
console.log("PDF_PARSE_FAILURES:", failed);
console.log("QUESTION_CANDIDATE_FILES:", reports.filter(x => !x.parse_error).length);
console.log("QUESTION_CANDIDATES:", JSON.stringify(reports));
console.log("READ_ONLY_R2_INVENTORY: true");
console.log("TURSO_WRITES: 0");
