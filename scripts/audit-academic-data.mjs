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

const expectedTables = [
  "institutions", "faculties", "departments", "programmes", "academic_levels",
  "courses", "course_offerings", "course_prerequisites", "course_topics",
  "topic_subtopics", "question_categories", "question_sources", "question_sets",
  "questions", "question_options", "question_set_items", "department_courses",
  "course_syllabus_topics", "learning_topics", "learning_lessons",
  "learning_question_drafts", "material_topics", "content_import_batches",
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

const d1OperationalContentTables = ["question_bank", "materials", "exam_attempts"];

async function audit(label, query) {
  const rows = await query("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name");
  const present = new Set(rows.map(row => String(row.name)));
  console.log(`\n[${label}] academic table inventory`);
  console.log("present_expected_tables:", expectedTables.filter(name => present.has(name)).join(",") || "(none)");
  console.log("missing_expected_tables:", expectedTables.filter(name => !present.has(name)).join(",") || "(none)");
  const tablesToCount = label === "Cloudflare D1" ? [...expectedTables, ...d1OperationalContentTables] : expectedTables;\n  for (const table of tablesToCount) {
    if (!present.has(table)) {
      console.log(`rows.${table}: MISSING_TABLE`);
      continue;
    }
    const result = await query(`SELECT COUNT(*) AS row_count FROM "${table}"`);
    console.log(`rows.${table}:`, Number(result[0]?.row_count || 0));
  }
}

const turso = createClient({ url: tursoUrl, authToken: tursoToken });
try {
  await audit("Cloudflare D1", d1Query);
  await audit("Turso", async sql => {
    const result = await turso.execute(sql);
    return result.rows.map(row => Object.fromEntries(Object.entries(row)));
  });
  console.log("\nAUDIT_MODE: READ_ONLY");
  console.log("No INSERT, UPDATE, DELETE, schema changes, student rows, or record contents were requested.");
} finally {
  await turso.close();
}
