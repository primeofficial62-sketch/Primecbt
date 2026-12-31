import { createClient } from "@libsql/client";

const accountId = process.env.CLOUDFLARE_ACCOUNT_ID;
const apiToken = process.env.CLOUDFLARE_API_TOKEN;
const databaseId = process.env.PRIME_CBT_D1_ID;
const tursoUrl = process.env.TURSO_DATABASE_URL;
const tursoToken = process.env.TURSO_AUTH_TOKEN;

for (const [name, value] of Object.entries({ accountId, apiToken, databaseId, tursoUrl, tursoToken })) {
  if (!value) throw new Error(`Missing required environment variable: ${name}`);
}
if (!tursoUrl.startsWith("libsql://")) throw new Error("TURSO_DATABASE_URL must use libsql://.");

const d1OperationalTables = ["exam_attempts", "ai_usage_events", "ai_usage_reservations", "page_explanations", "api_keys"];

const expectedTables = [
  "institutions", "faculties", "departments", "programmes", "academic_levels",
  "courses", "course_offerings", "course_prerequisites", "course_topics",
  "topic_subtopics", "question_categories", "question_sources", "question_sets",
  "questions", "question_options", "question_set_items", "department_courses",
  "course_syllabus_topics", "learning_topics", "learning_lessons",
  "learning_question_drafts", "material_topics", "materials", "question_bank", "course_materials", "content_import_batches",
  "content_external_ids"
];

async function d1Query(sql) {
  const url = `https://api.cloudflare.com/client/v4/accounts/${accountId}/d1/database/${databaseId}/query`;
  const response = await fetch(url, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiToken}`,
      "Content-Type": "application/json"
    },
    body: JSON.stringify({ sql })
  });
  const payload = await response.json();
  if (!response.ok || payload.success !== true) {
    throw new Error(`D1 read-only query failed (HTTP ${response.status}): ${JSON.stringify(payload.errors || [])}`);
  }
  return payload.result?.[0]?.results || [];
}

async function audit(label, query) {
  const rows = await query("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name");
  const present = new Set(rows.map(row => String(row.name)));
  console.log(`\n[${label}] academic table inventory`);
  console.log("present_expected_tables:", expectedTables.filter(name => present.has(name)).join(",") || "(none)");
  console.log("missing_expected_tables:", expectedTables.filter(name => !present.has(name)).join(",") || "(none)");
  for (const table of expectedTables) {
    if (!present.has(table)) {
      console.log(`rows.${table}: MISSING_TABLE`);
      continue;
    }
    const result = await query(`SELECT COUNT(*) AS row_count FROM "${table}"`);
    console.log(`rows.${table}:`, Number(result[0]?.row_count || 0));
  }
  if (label === "Cloudflare D1") {
    console.log("D1-only operational tables:");
    for (const table of d1OperationalTables) {
      if (!present.has(table)) {
        console.log(`rows.${table}: MISSING_TABLE`);
        continue;
      }
      const result = await query(`SELECT COUNT(*) AS row_count FROM "${table}"`);
      console.log(`rows.${table}:`, Number(result[0]?.row_count || 0));
    }
  }
}


async function auditDirectoryParity() {
  console.log("\nDIRECTORY_ROW_PARITY (D1 is the target application authority; Turso is the current comparison source):");
  for (const table of ["institutions", "faculties", "departments", "programmes", "academic_levels"]) {
    const d1Rows = await d1Query(`SELECT COUNT(*) AS row_count FROM "${table}"`);
    const tursoRows = await turso.execute(`SELECT COUNT(*) AS row_count FROM "${table}"`);
    console.log(table + ": D1=" + Number(d1Rows[0]?.row_count || 0) + ", Turso=" + Number(tursoRows.rows[0]?.row_count || 0));
  }
  const materialRows = await turso.execute("SELECT status,COUNT(*) AS row_count FROM course_materials GROUP BY status ORDER BY status");
  console.log("TURSO_COURSE_MATERIALS_STATUS:", JSON.stringify(materialRows.rows.map(row => Object.fromEntries(Object.entries(row)))));
  const materialMapping = await turso.execute("SELECT COUNT(*) AS total, SUM(CASE WHEN course_id IS NULL THEN 1 ELSE 0 END) AS unmapped, SUM(CASE WHEN status='duplicate' THEN 1 ELSE 0 END) AS duplicate, COUNT(DISTINCT source_etag) AS unique_etags FROM course_materials");
  console.log("TURSO_COURSE_MATERIALS_MAPPING:", JSON.stringify(materialMapping.rows.map(row => Object.fromEntries(Object.entries(row)))));
  const externalMappings = await turso.execute("SELECT source_system,source_table,target_table,COUNT(*) AS mapping_count FROM content_external_ids GROUP BY source_system,source_table,target_table ORDER BY source_system,source_table,target_table");
  console.log("TURSO_CONTENT_EXTERNAL_ID_GROUPS:", JSON.stringify(externalMappings.rows.map(row => Object.fromEntries(Object.entries(row)))));
}

async function auditR2MaterialInventory() {
  const base = `https://api.cloudflare.com/client/v4/accounts/${accountId}/r2/buckets/prime-cbt-pdfs/objects`;
  let cursor = "";
  let total = 0;
  let pdf = 0;
  let otherDocs = 0;
  let bytes = 0;
  const objectManifest = [];
  try {
    do {
      const url = new URL(base);
      url.searchParams.set("per_page", "1000");
      url.searchParams.set("prefix", "course-materials/");
      if (cursor) url.searchParams.set("cursor", cursor);
      const response = await fetch(url, { headers: { Authorization: `Bearer ${apiToken}` } });
      const payload = await response.json();
      if (!response.ok || payload.success !== true) {
        console.log("R2 course-material inventory unavailable:", JSON.stringify(payload.errors || []));
        return;
      }
      const objects = payload.result || [];
      total += objects.length;
      for (const object of objects) objectManifest.push({ key: object.key, size: Number(object.size || 0), etag: object.etag || "", contentType: object.http_metadata?.contentType || "" });
      for (const object of objects) {
        const key = String(object.key || "").toLowerCase();
        if (key.endsWith(".pdf")) pdf++;
        else if ([".ppt",".pptx",".doc",".docx",".txt"].some(ext => key.endsWith(ext))) otherDocs++;
        bytes += Number(object.size || 0);
      }
      cursor = payload.result_info?.is_truncated ? (payload.result_info?.cursor || "") : "";
      if (payload.result_info?.is_truncated && !cursor) throw new Error("R2 pagination was truncated without a cursor.");
    } while (cursor);
    console.log(`R2 course-material objects: ${total}; PDFs: ${pdf}; other documents: ${otherDocs}; total bytes: ${bytes}`);
    console.log("R2_UNIQUE_CONTENTS_BY_ETAG:", new Set(objectManifest.map(item => item.etag).filter(Boolean)).size);
    console.log("R2_OBJECT_MANIFEST:", JSON.stringify(objectManifest));
  } catch (error) {
    console.log("R2 course-material inventory unavailable:", error?.message || String(error));
  }
}

const turso = createClient({ url: tursoUrl, authToken: tursoToken });
try {
  await audit("Cloudflare D1", d1Query);
  await auditR2MaterialInventory();
  await audit("Turso", async sql => {
    const result = await turso.execute(sql);
    return result.rows.map(row => Object.fromEntries(Object.entries(row)));
  });
  await auditDirectoryParity();
  console.log("\nAUDIT_MODE: READ_ONLY");
  console.log("No INSERT, UPDATE, DELETE, schema changes, student rows, or record contents were requested.");
} finally {
  await turso.close();
}
