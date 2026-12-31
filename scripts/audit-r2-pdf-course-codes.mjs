import { createClient } from "@libsql/client";
import { createRequire } from "node:module";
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

const codePattern = /\b[A-Z]{2,4}[-_ ]?\d{3}\b/g;
const objects = await listObjects();
const unique = new Map();
for (const object of objects) {
  if (!String(object.key || "").toLowerCase().endsWith(".pdf")) continue;
  const identity = object.etag || object.key;
  if (!unique.has(identity)) unique.set(identity, object);
}
console.log(`R2_PDF_OBJECTS: ${objects.length}; UNIQUE_PDF_CONTENTS: ${unique.size}`);

const codeCounts = new Map();
let parsed = 0;
let failed = 0;
for (const object of unique.values()) {
  try {
    const url = base + "/" + encodeURIComponent(object.key);
    const response = await fetch(url, {
      headers: { Authorization: `Bearer ${apiToken}` },
      signal: AbortSignal.timeout(120000)
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const buffer = Buffer.from(await response.arrayBuffer());
    const data = await pdfParse(buffer, { max: 3 });
    const name = String(object.key || "").split("/").pop().toUpperCase();
    const candidates = new Set([
      ...name.matchAll(codePattern),
      ...String(data.text || "").toUpperCase().matchAll(codePattern)
    ].map(match => match[0].replace(/[ _]/g, "-")));
    for (const code of candidates) codeCounts.set(code, (codeCounts.get(code) || 0) + 1);
    parsed++;
  } catch (error) {
    failed++;
    console.log("PDF_PARSE_SKIPPED:", String(object.key || "").split("/").pop().replace(/[A-Za-z]+_[A-Za-z]+_[A-Za-z]+/g,"[redacted]"), error?.message || String(error));
  }
}
console.log(`PDF_PARSE_SUMMARY: parsed=${parsed}; skipped=${failed}`);
console.log("COURSE_CODE_CANDIDATES:", JSON.stringify([...codeCounts.entries()].sort((a,b)=>a[0].localeCompare(b[0]))));
