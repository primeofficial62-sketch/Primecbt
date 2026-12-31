import { createClient } from "@libsql/client";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";

const here = dirname(fileURLToPath(import.meta.url));
const migrationPath = resolve(here, "../turso/migrations/0001_academic_content.sql");
const url = process.env.TURSO_DATABASE_URL;
const authToken = process.env.TURSO_AUTH_TOKEN;

if (!url || !url.startsWith("libsql://") || !authToken) {
  throw new Error("Set TURSO_DATABASE_URL (libsql://...) and TURSO_AUTH_TOKEN before running migrations.");
}

const client = createClient({ url, authToken });
const version = "0001_academic_content";

try {
  await client.execute(`
    CREATE TABLE IF NOT EXISTS turso_schema_migrations (
      version TEXT PRIMARY KEY,
      applied_at TEXT NOT NULL DEFAULT (datetime('now'))
    )
  `);

  const applied = await client.execute({
    sql: "SELECT version FROM turso_schema_migrations WHERE version = ?",
    args: [version]
  });
  if (applied.rows.length) {
    console.log(version + " already applied; no changes made.");
  } else {
    const sql = await readFile(migrationPath, "utf8");
    await client.executeMultiple(sql);
    await client.execute({
      sql: "INSERT INTO turso_schema_migrations(version) VALUES (?)",
      args: [version]
    });
    console.log(version + " applied successfully.");
  }

  const tables = await client.execute(
    "SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name"
  );
  console.log("Turso tables:", tables.rows.map(row => row.name).join(", "));
} finally {
  await client.close();
}
