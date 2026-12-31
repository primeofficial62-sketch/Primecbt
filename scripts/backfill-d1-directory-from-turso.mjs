import { createClient } from "@libsql/client";

const accountId = process.env.CLOUDFLARE_ACCOUNT_ID;
const apiToken = process.env.CLOUDFLARE_API_TOKEN;
const databaseId = process.env.PRIME_CBT_D1_ID;
const tursoUrl = process.env.TURSO_DATABASE_URL;
const tursoToken = process.env.TURSO_AUTH_TOKEN;
const apply = process.env.PRIME_CBT_D1_DIRECTORY_BACKFILL === "APPLY";

for (const [name, value] of Object.entries({ accountId, apiToken, databaseId, tursoUrl, tursoToken })) {
  if (!value) throw new Error(`Missing required environment variable: ${name}`);
}
if (!tursoUrl.startsWith("libsql://")) throw new Error("TURSO_DATABASE_URL must use libsql://.");

const turso = createClient({ url: tursoUrl, authToken: tursoToken });
const d1Endpoint = `https://api.cloudflare.com/client/v4/accounts/${accountId}/d1/database/${databaseId}/query`;

async function d1Request(sql) {
  const response = await fetch(d1Endpoint, {
    method: "POST",
    headers: { Authorization: `Bearer ${apiToken}`, "Content-Type": "application/json" },
    body: JSON.stringify({ sql }),
  });
  const payload = await response.json();
  if (!response.ok || payload.success !== true) {
    throw new Error(`D1 query failed (HTTP ${response.status}): ${JSON.stringify(payload.errors || [])}`);
  }
  return payload.result?.[0] || {};
}
async function d1Rows(sql) {
  const result = await d1Request(sql);
  return result.results || [];
}
async function d1Insert(sql) {
  const result = await d1Request(sql);
  return Number(result.meta?.changes || 0);
}
function plain(rows) {
  return rows.map(row => Object.fromEntries(Object.entries(row)));
}
function key(value) {
  return String(value ?? "");
}
function sqlText(value) {
  if (value === null || value === undefined) return "NULL";
  const text = String(value);
  if (text.includes(String.fromCharCode(0))) throw new Error("Directory text contains a NUL byte; refusing import.");
  return "'" + text.replace(/'/g, "''") + "'";
}
function sameFields(a, b, fields) {
  return fields.every(field => key(a[field]) === key(b[field]));
}
function assertSubsetAndNoConflict(name, d1Rows, sourceRows, fields) {
  const sourceById = new Map(sourceRows.map(row => [key(row.id), row]));
  const d1ById = new Map(d1Rows.map(row => [key(row.id), row]));
  const mismatch = d1Rows.filter(row => {
    const source = sourceById.get(key(row.id));
    return !source || !sameFields(row, source, fields);
  });
  if (mismatch.length) throw new Error(`${name}: ${mismatch.length} existing D1 rows do not exactly match Turso; no writes performed.`);
  const missing = sourceRows.filter(row => !d1ById.has(key(row.id)));
  const slugKeys = new Set(d1Rows.map(row => key(row.institution_id) + "|" + key(row.slug)));
  const conflicts = missing.filter(row => slugKeys.has(key(row.institution_id) + "|" + key(row.slug)));
  if (conflicts.length) throw new Error(`${name}: ${conflicts.length} unique-slug conflicts; no writes performed.`);
  return missing;
}
async function insertBatches(table, columns, rows, batchSize = 150) {
  let changes = 0;
  for (let start = 0; start < rows.length; start += batchSize) {
    const batch = rows.slice(start, start + batchSize);
    const values = batch.map(row => "(" + columns.map(column => sqlText(row[column])).join(",") + ")").join(",");
    const sql = `INSERT OR IGNORE INTO "${table}" (${columns.map(column => `"${column}"`).join(",")}) VALUES ${values}`;
    changes += await d1Insert(sql);
    await new Promise(resolve => setTimeout(resolve, 75));
  }
  return changes;
}

console.log("D1_DIRECTORY_BACKFILL_MODE:", apply ? "APPLY_ADDITIVE_INSERTS" : "DRY_RUN");
console.log("Preflight: reading only institutional directory rows and mapping counts.");

const [d1Institutions, tursoInstitutionsResult] = await Promise.all([
  d1Rows("SELECT id,name,slug FROM institutions"),
  turso.execute("SELECT id,name,slug FROM institutions"),
]);
const institutions = plain(tursoInstitutionsResult.rows);
const institutionIds = new Set(institutions.map(row => key(row.id)));
if (d1Institutions.length !== institutions.length ||
    d1Institutions.some(row => {
      const source = institutions.find(item => key(item.id) === key(row.id));
      return !source || !sameFields(row, source, ["id","name","slug"]);
    })) {
  throw new Error("Institution directory IDs or fields do not match between D1 and Turso; no writes performed.");
}

const [d1Faculties, tursoFacultiesResult, d1Departments, tursoDepartmentsResult] = await Promise.all([
  d1Rows("SELECT id,institution_id,name,slug FROM faculties"),
  turso.execute("SELECT id,institution_id,name,slug FROM faculties"),
  d1Rows("SELECT id,institution_id,faculty_id,name,slug FROM departments"),
  turso.execute("SELECT id,institution_id,faculty_id,name,slug FROM departments"),
]);
const tursoFaculties = plain(tursoFacultiesResult.rows);
const tursoDepartments = plain(tursoDepartmentsResult.rows);
const missingFaculties = assertSubsetAndNoConflict("faculties", d1Faculties, tursoFaculties, ["id","institution_id","name","slug"]);
const missingDepartments = assertSubsetAndNoConflict("departments", d1Departments, tursoDepartments, ["id","institution_id","faculty_id","name","slug"]);

const d1FacultyIds = new Set(d1Faculties.map(row => key(row.id)));
const tursoFacultyIds = new Set(tursoFaculties.map(row => key(row.id)));
const d1DepartmentIds = new Set(d1Departments.map(row => key(row.id)));
for (const row of tursoFaculties) {
  if (!institutionIds.has(key(row.institution_id))) throw new Error("A Turso faculty references an institution absent from D1; no writes performed.");
}
for (const row of tursoDepartments) {
  if (!institutionIds.has(key(row.institution_id)) || (row.faculty_id && !tursoFacultyIds.has(key(row.faculty_id)))) {
    throw new Error("A Turso department has an unresolved institution/faculty reference; no writes performed.");
  }
}
for (const row of d1Departments) {
  if (row.faculty_id && !d1FacultyIds.has(key(row.faculty_id))) throw new Error("An existing D1 department references a missing D1 faculty; no writes performed.");
}
if (d1Departments.some(row => !tursoDepartments.some(source => key(source.id) === key(row.id)))) {
  throw new Error("An existing D1 department is absent from Turso; no writes performed.");
}
if (d1Faculties.some(row => !tursoFaculties.some(source => key(source.id) === key(row.id)))) {
  throw new Error("An existing D1 faculty is absent from Turso; no writes performed.");
}
if (missingDepartments.some(row => row.faculty_id && !tursoFacultyIds.has(key(row.faculty_id)))) {
  throw new Error("A missing department references a faculty absent from Turso; no writes performed.");
}
if (missingDepartments.some(row => row.faculty_id && !d1FacultyIds.has(key(row.faculty_id)) && !missingFaculties.some(faculty => key(faculty.id) === key(row.faculty_id)))) {
  throw new Error("A missing department references a faculty that will not exist in D1 after this import; no writes performed.");
}

const [d1Programmes, tursoProgrammesResult, d1Levels, tursoLevelsResult] = await Promise.all([
  d1Rows("SELECT id,institution_id,department_id,name,slug,status FROM programmes"),
  turso.execute("SELECT id,institution_id,department_id,name,slug,status FROM programmes"),
  d1Rows("SELECT id,institution_id,name,sort_order FROM academic_levels"),
  turso.execute("SELECT id,institution_id,level_name AS name,sort_order FROM academic_levels"),
]);
const programmeKey = row => key(row.institution_id) + "|" + key(row.slug);
const tursoProgrammeMap = new Map(plain(tursoProgrammesResult.rows).map(row => [programmeKey(row), row]));
if (d1Programmes.length !== tursoProgrammeMap.size ||
    d1Programmes.some(row => {
      const source = tursoProgrammeMap.get(programmeKey(row));
      return !source || !sameFields(row, source, ["department_id","name","slug","status"]);
    })) {
  throw new Error("Programme directory semantics do not match; no writes performed.");
}
const levelKey = row => key(row.institution_id) + "|" + key(row.name);
const tursoLevelMap = new Map(plain(tursoLevelsResult.rows).map(row => [levelKey(row), row]));
if (d1Levels.length !== tursoLevelMap.size ||
    d1Levels.some(row => {
      const source = tursoLevelMap.get(levelKey(row));
      return !source || !sameFields(row, source, ["name","sort_order"]);
    })) {
  throw new Error("Academic-level directory semantics do not match; no writes performed.");
}

const mappingResult = await turso.execute("SELECT source_table,COUNT(*) AS mapping_count FROM content_external_ids WHERE source_system='repo_static_academics' AND target_table=source_table GROUP BY source_table");
const mappings = Object.fromEntries(mappingResult.rows.map(row => [key(row.source_table), Number(row.mapping_count || 0)]));
if (mappings.faculties !== missingFaculties.length || mappings.departments !== missingDepartments.length) {
  throw new Error("External-ID mappings do not exactly cover the missing D1 directory rows; no writes performed.");
}

console.log("DIRECTORY_BACKFILL_PREFLIGHT: PASS");
console.log("Missing faculties:", missingFaculties.length);
console.log("Missing departments:", missingDepartments.length);
console.log("No existing D1 rows will be updated or deleted.");
console.log("All missing department/faculty/institution references are resolved.");

if (!apply) {
  console.log("DRY_RUN_COMPLETE: no writes performed. Set PRIME_CBT_D1_DIRECTORY_BACKFILL=APPLY to execute additive INSERT OR IGNORE statements.");
  await turso.close();
  process.exit(0);
}

const insertedFaculties = await insertBatches("faculties", ["id","institution_id","name","slug"], missingFaculties);
const insertedDepartments = await insertBatches("departments", ["id","institution_id","faculty_id","name","slug"], missingDepartments);
const [facultyCountRows, departmentCountRows] = await Promise.all([
  d1Rows("SELECT COUNT(*) AS row_count FROM faculties"),
  d1Rows("SELECT COUNT(*) AS row_count FROM departments"),
]);
const facultyCount = Number(facultyCountRows[0]?.row_count || 0);
const departmentCount = Number(departmentCountRows[0]?.row_count || 0);
if (facultyCount !== tursoFaculties.length || departmentCount !== tursoDepartments.length) {
  throw new Error(`Post-import verification failed: D1 faculties=${facultyCount}/${tursoFaculties.length}, departments=${departmentCount}/${tursoDepartments.length}. Rerun is safe; no existing rows were updated or deleted.`);
}
console.log("D1_DIRECTORY_BACKFILL_RESULT:", JSON.stringify({
  inserted_faculties: insertedFaculties,
  inserted_departments: insertedDepartments,
  verified_faculty_count: facultyCount,
  verified_department_count: departmentCount,
  idempotent: true,
  operations: "INSERT OR IGNORE only",
}));
await turso.close();
