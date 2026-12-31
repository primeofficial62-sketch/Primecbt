import { createClient } from "@libsql/client";
import { readFile, readdir } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { dirname, resolve, basename } from "node:path";

const here = dirname(fileURLToPath(import.meta.url));
const migrationsDir = resolve(here, "../turso/migrations");
const url = process.env.TURSO_DATABASE_URL;
const authToken = process.env.TURSO_AUTH_TOKEN;

if (!url || !url.startsWith("libsql://") || !authToken) {
  throw new Error("Set TURSO_DATABASE_URL (libsql://...) and TURSO_AUTH_TOKEN before running migrations.");
}

const client = createClient({ url, authToken });

try {
  await client.execute(`
    CREATE TABLE IF NOT EXISTS turso_schema_migrations (
      version TEXT PRIMARY KEY,
      applied_at TEXT NOT NULL DEFAULT (datetime('now'))
    )
  `);

  const files = (await readdir(migrationsDir))
    .filter(name => name.endsWith(".sql") && name.slice(0,4).length === 4 && [...name.slice(0,4)].every(char => char >= "0" && char <= "9") && name[4] === "_")
    .sort();

  if (!files.length) throw new Error("No Turso SQL migrations were found.");

  for (const file of files) {
    const version = basename(file, ".sql");
    const applied = await client.execute({
      sql: "SELECT version FROM turso_schema_migrations WHERE version = ?",
      args: [version]
    });
    if (applied.rows.length) {
      console.log(version + " already applied; no changes made.");
      continue;
    }
    const sql = await readFile(resolve(migrationsDir, file), "utf8");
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
