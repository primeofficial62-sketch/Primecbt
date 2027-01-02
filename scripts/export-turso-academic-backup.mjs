import { createClient } from "@libsql/client";
import { createHash } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

const url = process.env.TURSO_DATABASE_URL;
const authToken = process.env.TURSO_AUTH_TOKEN;
if (!url?.startsWith("libsql://") || !authToken) {
  throw new Error("Turso credentials are missing or invalid.");
}

// Deliberate academic-only allowlist. Never export student, auth, payment,
// subscription, admin, community, notification, or other personal records.
const TABLES = [
  "institutions",
  "faculties",
  "departments",
  "programmes",
  "academic_levels",
  "courses",
  "course_offerings",
  "course_prerequisites",
  "course_topics",
  "topic_subtopics",
  "question_categories",
  "question_sources",
  "question_sets",
  "questions",
  "question_options",
  "question_set_items",
  "question_category_links",
  "course_materials",
  "content_import_batches",
  "content_external_ids"
];

const db = createClient({ url, authToken });
const backup = {
  format: "prime-cbt-academic-content",
  format_version: 1,
  source: "Turso academic-content database",
  scope: "academic catalogue, course offerings, topics, subtopics, question banks and R2 material metadata; no PDF binaries or student data",
  record_counts: {},
  table_sha256: {},
  tables: {}
};

try {
  for (const table of TABLES) {
    const result = await db.execute('SELECT * FROM "' + table + '"');
    const rows = result.rows.map(row => Object.fromEntries(Object.entries(row)));
    // Stable ordering makes the backup reproducible and avoids commits when
    // the underlying academic content has not changed.
    rows.sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b)));
    const serialized = JSON.stringify(rows);
    backup.tables[table] = rows;
    backup.record_counts[table] = rows.length;
    backup.table_sha256[table] = createHash("sha256").update(serialized).digest("hex");
  }
} finally {
  await db.close();
}

const content = JSON.stringify(backup, null, 2) + "\n";
const output = path.resolve("backups/academic-catalogue/prime-cbt-academic-content.json");
await mkdir(path.dirname(output), { recursive: true });
await writeFile(output, content, "utf8");
console.log("ACADEMIC_BACKUP_PATH", output);
console.log("ACADEMIC_BACKUP_TABLES", TABLES.length);
console.log("ACADEMIC_BACKUP_RECORD_COUNTS", JSON.stringify(backup.record_counts));
console.log("ACADEMIC_BACKUP_BYTES", Buffer.byteLength(content));
console.log("ACADEMIC_BACKUP_SHA256", createHash("sha256").update(content).digest("hex"));
