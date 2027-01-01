import { createClient } from "@libsql/client";
import { createHash } from "node:crypto";

const accountId = process.env.CLOUDFLARE_ACCOUNT_ID;
const apiToken = process.env.CLOUDFLARE_API_TOKEN;
const databaseId = process.env.PRIME_CBT_D1_ID;
const tursoUrl = process.env.TURSO_DATABASE_URL;
const tursoToken = process.env.TURSO_AUTH_TOKEN;
for (const [name, value] of Object.entries({ accountId, apiToken, databaseId, tursoUrl, tursoToken })) {
  if (!value) throw new Error(`Missing required environment variable: ${name}`);
}
if (!tursoUrl.startsWith("libsql://")) throw new Error("TURSO_DATABASE_URL must use libsql://.");

async function d1Query(sql) {
  const url = `https://api.cloudflare.com/client/v4/accounts/${accountId}/d1/database/${databaseId}/query`;
  const response = await fetch(url, {
    method: "POST",
    headers: { Authorization: `Bearer ${apiToken}`, "Content-Type": "application/json" },
    body: JSON.stringify({ sql })
  });
  const payload = await response.json();
  if (!response.ok || payload.success !== true) {
    throw new Error(`D1 source read failed (HTTP ${response.status}): ${JSON.stringify(payload.errors || [])}`);
  }
  return payload.result?.[0]?.results || [];
}

const turso = createClient({ url: tursoUrl, authToken: tursoToken });
const specs = [
  {
    source: "institutions", target: "institutions",
    select: "SELECT id,name,slug,status FROM institutions ORDER BY id",
    columns: ["id","name","slug","country_code","status"],
    map: r => ({ id:r.id, name:r.name, slug:r.slug, country_code:"NG", status:r.status || "active" }),
    insert: "INSERT OR IGNORE INTO institutions (id,name,slug,country_code,status) VALUES (?,?,?,?,?)",
    key: r => r.slug
  },
  {
    source: "faculties", target: "faculties",
    select: "SELECT id,institution_id,name,slug FROM faculties ORDER BY id",
    columns: ["id","institution_id","name","slug"],
    map: r => ({ id:r.id, institution_id:r.institution_id, name:r.name, slug:r.slug }),
    insert: "INSERT OR IGNORE INTO faculties (id,institution_id,name,slug) VALUES (?,?,?,?)",
    key: r => r.institution_id + "|" + r.slug
  },
  {
    source: "departments", target: "departments",
    select: "SELECT id,institution_id,faculty_id,name,slug FROM departments ORDER BY id",
    columns: ["id","institution_id","faculty_id","name","slug"],
    map: r => ({ id:r.id, institution_id:r.institution_id, faculty_id:r.faculty_id ?? null, name:r.name, slug:r.slug }),
    insert: "INSERT OR IGNORE INTO departments (id,institution_id,faculty_id,name,slug) VALUES (?,?,?,?,?)",
    key: r => r.institution_id + "|" + r.slug
  },
  {
    source: "programmes", target: "programmes",
    select: "SELECT id,institution_id,department_id,name,award,slug,status FROM programmes ORDER BY id",
    columns: ["id","institution_id","department_id","name","award","slug","status"],
    map: r => ({ id:r.id, institution_id:r.institution_id, department_id:r.department_id, name:r.name, award:r.award ?? null, slug:r.slug, status:r.status || "active" }),
    insert: "INSERT OR IGNORE INTO programmes (id,institution_id,department_id,name,award,slug,status) VALUES (?,?,?,?,?,?,?)",
    key: r => r.institution_id + "|" + r.slug
  },
  {
    source: "academic_levels", target: "academic_levels",
    select: "SELECT id,institution_id,name,sort_order FROM academic_levels ORDER BY institution_id,sort_order,id",
    columns: ["id","institution_id","level_code","level_name","sort_order"],
    map: r => {
      const match = String(r.name || "").match(/(100|200|300|400|500|600)/);
      const code = match?.[1] || String(r.sort_order || "").match(/100|200|300|400|500|600/)?.[0];
      if (!code) throw new Error(`Cannot map academic level '${r.name}' to a supported level code.`);
      return { id:r.id, institution_id:r.institution_id, level_code:code, level_name:r.name, sort_order:Number(r.sort_order || code) };
    },
    insert: "INSERT OR IGNORE INTO academic_levels (id,institution_id,level_code,level_name,sort_order) VALUES (?,?,?,?,?)",
    key: r => r.institution_id + "|" + r.level_code
  }
];

function valueEqual(a,b) { return (a ?? null) === (b ?? null); }
const expectedByTable = new Map();
try {
  const mapped = [];
  for (const spec of specs) {
    const sourceRows = await d1Query(spec.select);
    const rows = sourceRows.map(spec.map);
    const ids = new Set();
    const keys = new Set();
    for (const row of rows) {
      if (!row.id || ids.has(row.id)) throw new Error(`Duplicate/missing source ID in ${spec.source}.`);
      if (keys.has(spec.key(row))) throw new Error(`Duplicate natural key in ${spec.source}: ${spec.key(row)}`);
      ids.add(row.id); keys.add(spec.key(row));
    }
    expectedByTable.set(spec.target, rows);
    mapped.push({ spec, rows });
    console.log(`SOURCE ${spec.source}: ${rows.length}`);
  }

  const institutions = new Set(expectedByTable.get("institutions").map(r=>r.id));
  const faculties = new Map(expectedByTable.get("faculties").map(r=>[r.id,r.institution_id]));
  const departments = new Map(expectedByTable.get("departments").map(r=>[r.id,r.institution_id]));
  for (const r of expectedByTable.get("faculties")) if (!institutions.has(r.institution_id)) throw new Error(`Orphan faculty ${r.id}`);
  for (const r of expectedByTable.get("departments")) {
    if (!institutions.has(r.institution_id)) throw new Error(`Orphan department institution ${r.id}`);
    if (r.faculty_id && faculties.get(r.faculty_id) !== r.institution_id) throw new Error(`Orphan/mismatched department faculty ${r.id}`);
  }
  for (const r of expectedByTable.get("programmes")) {
    if (!institutions.has(r.institution_id) || departments.get(r.department_id) !== r.institution_id) throw new Error(`Orphan programme ${r.id}`);
  }
  for (const r of expectedByTable.get("academic_levels")) if (!institutions.has(r.institution_id)) throw new Error(`Orphan academic level ${r.id}`);

  for (const {spec, rows} of mapped) {
    const existingResult = await turso.execute(`SELECT ${spec.columns.join(",")} FROM "${spec.target}"`);
    const existing = existingResult.rows.map(row => Object.fromEntries(spec.columns.map(c=>[c,row[c]])));
    const byId = new Map(existing.map(r=>[r.id,r]));
    const byKey = new Map(existing.map(r=>[spec.key(r),r]));
    for (const row of rows) {
      const prior = byId.get(row.id);
      if (prior && spec.columns.some(c=>!valueEqual(prior[c],row[c]))) {
        throw new Error(`Target conflict: ${spec.target} ID ${row.id} already exists with different values. No overwrite attempted.`);
      }
      const natural = byKey.get(spec.key(row));
      if (natural && natural.id !== row.id) {
        throw new Error(`Target natural-key conflict in ${spec.target}: ${spec.key(row)}. No write attempted.`);
      }
    }
  }

  const statements = [];
  for (const {spec, rows} of mapped) {
    for (const row of rows) {
      statements.push({
        sql: spec.insert,
        args: spec.columns.map(c => row[c])
      });
    }
  }
  for (let i=0;i<statements.length;i+=80) await turso.batch(statements.slice(i,i+80), "write");

  // The academic-level model is institution-scoped. Seed the six supported levels
  // for every institution, not only the one institution represented in the D1 seed rows.
  const allInstitutions = await turso.execute("SELECT id FROM institutions ORDER BY id");
  const levelCodes = ["100","200","300","400","500","600"];
  const levelStatements = [];
  for (const institution of allInstitutions.rows) {
    for (const code of levelCodes) {
      const id = "level_" + createHash("sha256").update(String(institution.id) + "|" + code).digest("hex").slice(0,24);
      levelStatements.push({
        sql: "INSERT OR IGNORE INTO academic_levels (id,institution_id,level_code,level_name,sort_order) VALUES (?,?,?,?,?)",
        args: [id, String(institution.id), code, code + " Level", Number(code)]
      });
    }
  }
  for (let i=0;i<levelStatements.length;i+=80) await turso.batch(levelStatements.slice(i,i+80), "write");
  const levelCoverage = await turso.execute("SELECT COUNT(*) AS total, COUNT(DISTINCT institution_id) AS institutions, SUM(CASE WHEN level_code IN ('100','200','300','400','500','600') THEN 1 ELSE 0 END) AS supported FROM academic_levels");
  const expectedLevelRows = allInstitutions.rows.length * 6;
  if (Number(levelCoverage.rows[0].total) !== expectedLevelRows || Number(levelCoverage.rows[0].supported) !== expectedLevelRows) {
    throw new Error("Institution academic-level coverage failed: expected " + expectedLevelRows + ", found " + Number(levelCoverage.rows[0].total));
  }
  console.log("ACADEMIC_LEVELS_SEEDED_FOR_INSTITUTIONS:", allInstitutions.rows.length);
  console.log("ACADEMIC_LEVEL_ROWS_VERIFIED:", expectedLevelRows);

  for (const {spec, rows} of mapped) {
    const result = await turso.execute(`SELECT ${spec.columns.join(",")} FROM "${spec.target}"`);
    const actual = result.rows.map(row=>Object.fromEntries(spec.columns.map(c=>[c,row[c]])));
    const byId = new Map(actual.map(r=>[r.id,r]));
    for (const row of rows) {
      const saved = byId.get(row.id);
      if (!saved || spec.columns.some(c=>!valueEqual(saved[c],row[c]))) {
        throw new Error(`Post-import verification failed for ${spec.target} ID ${row.id}.`);
      }
    }
    console.log(`VERIFIED ${spec.target}: ${rows.length} source rows present and matching; destination total ${actual.length}`);
  }
  console.log("IMPORT_MODE: ADDITIVE_IDEMPOTENT");
  console.log("SOURCE_DATABASE: Cloudflare D1 only");
  console.log("DESTINATION_DATABASE: Turso academic only");
  console.log("Excluded: student profiles, authentication, sessions, payments, subscriptions, entitlements, progress, exam attempts, and user-owned records.");
} finally {
  await turso.close();
}

// Re-runnable additive import; this comment change triggers a fresh source-to-Turso parity pass.
