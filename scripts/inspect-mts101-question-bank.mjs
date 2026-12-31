import { createClient } from "@libsql/client";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const pdfParse = require("pdf-parse");
const accountId = process.env.CLOUDFLARE_ACCOUNT_ID;
const apiToken = process.env.CLOUDFLARE_API_TOKEN;
const url = process.env.TURSO_DATABASE_URL;
const authToken = process.env.TURSO_AUTH_TOKEN;
const db = createClient({ url, authToken });
const base = "https://api.cloudflare.com/client/v4/accounts/" + accountId + "/r2/buckets/prime-cbt-pdfs/objects";
try {
  const course = await db.execute({ sql: "SELECT id FROM courses WHERE institution_id=(SELECT id FROM institutions WHERE slug='funaab') AND course_code='MTS 101'" });
  if (!course.rows.length) throw new Error("MTS 101 course not found.");
  const material = await db.execute({ sql: "SELECT title,storage_key FROM course_materials WHERE course_id=? AND title LIKE '%MTS 101%' AND status='pending_review' ORDER BY title LIMIT 1", args: [String(course.rows[0].id)] });
  if (!material.rows.length) throw new Error("MTS 101 PDF not found.");
  const row = material.rows[0];
  const response = await fetch(base + "/" + encodeURIComponent(String(row.storage_key)), { headers: { Authorization: "Bearer " + apiToken } });
  if (!response.ok) throw new Error("R2 fetch failed: " + response.status);
  const pdf = await pdfParse(Buffer.from(await response.arrayBuffer()));
  const text = String(pdf.text || "");
  const keyAt = text.search(/Section B: Answer Key/i);
  console.log("MTS101_PAGES:", pdf.numpages);
  console.log("MTS101_KEY_SECTION:", keyAt >= 0 ? text.slice(keyAt, keyAt + 5000) : "NOT FOUND");
  console.log("READ_ONLY: true");
} finally { await db.close(); }
