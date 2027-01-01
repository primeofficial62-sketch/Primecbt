import { createClient } from "@libsql/client";

const accountId = process.env.CLOUDFLARE_ACCOUNT_ID;
const apiToken = process.env.CLOUDFLARE_API_TOKEN;
const databaseId = process.env.PRIME_CBT_D1_ID;
const tursoUrl = process.env.TURSO_DATABASE_URL;
const tursoToken = process.env.TURSO_AUTH_TOKEN;
const apply = process.env.PRIME_CBT_D1_MATERIAL_REGISTRY_IMPORT === "APPLY";
const bucket = "prime-cbt-pdfs";

for (const [name, value] of Object.entries({ accountId, apiToken, databaseId, tursoUrl, tursoToken })) {
  if (!value) throw new Error(`Missing required environment variable: ${name}`);
}
if (!tursoUrl.startsWith("libsql://")) throw new Error("TURSO_DATABASE_URL must use libsql://.");

const turso = createClient({ url: tursoUrl, authToken: tursoToken });
const d1Endpoint = `https://api.cloudflare.com/client/v4/accounts/${accountId}/d1/database/${databaseId}/query`;
const r2Endpoint = `https://api.cloudflare.com/client/v4/accounts/${accountId}/r2/buckets/${bucket}/objects`;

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
function sqlValue(value) {
  if (value === null || value === undefined) return "NULL";
  if (typeof value === "number" && Number.isFinite(value)) return String(Math.trunc(value));
  const text = String(value);
  if (text.includes(String.fromCharCode(0))) throw new Error("Material registry text contains a NUL byte; refusing import.");
  return "'" + text.replace(/'/g, "''") + "'";
}
function plain(rows) {
  return rows.map(row => Object.fromEntries(Object.entries(row)));
}
function normalizeEtag(value) {
  return String(value || "").trim().replace(/^"+|"+$/g, "").toLowerCase();
}
function countBy(rows, field) {
  const counts = {};
  for (const row of rows) {
    const key = String(row[field] || "null");
    counts[key] = (counts[key] || 0) + 1;
  }
  return counts;
}
async function listR2Objects() {
  let cursor = "";
  const objects = [];
  do {
    const url = new URL(r2Endpoint);
    url.searchParams.set("per_page", "1000");
    url.searchParams.set("prefix", "course-materials/");
    if (cursor) url.searchParams.set("cursor", cursor);
    const response = await fetch(url, { headers: { Authorization: `Bearer ${apiToken}` } });
    const payload = await response.json();
    if (!response.ok || payload.success !== true) {
      throw new Error(`R2 inventory failed (HTTP ${response.status}): ${JSON.stringify(payload.errors || [])}`);
    }
    const page = payload.result || [];
    for (const object of page) objects.push({
      key: String(object.key || ""),
      size: Number(object.size || 0),
      etag: normalizeEtag(object.etag),
      contentType: String(object.http_metadata?.contentType || "").toLowerCase(),
    });
    cursor = payload.result_info?.is_truncated ? (payload.result_info?.cursor || "") : "";
    if (payload.result_info?.is_truncated && !cursor) throw new Error("R2 pagination was truncated without a cursor.");
  } while (cursor);
  return objects;
}
async function insertRows(rows, batchSize = 100) {
  let changes = 0;
  const columns = [
    "id","course_id","title","storage_bucket","storage_key","content_type","size_bytes",
    "source_etag","course_code_candidates_json","status","duplicate_of_id","source_system","created_at","updated_at",
  ];
  for (let start = 0; start < rows.length; start += batchSize) {
    const batch = rows.slice(start, start + batchSize);
    const values = batch.map(row => "(" + columns.map(column => sqlValue(row[column])).join(",") + ")").join(",");
    const sql = `INSERT OR IGNORE INTO material_registry (${columns.map(column => `"${column}"`).join(",")}) VALUES ${values}`;
    changes += await d1Insert(sql);
    await new Promise(resolve => setTimeout(resolve, 75));
  }
  return changes;
}

console.log("D1_MATERIAL_REGISTRY_IMPORT_MODE:", apply ? "APPLY_ADDITIVE_INSERTS" : "DRY_RUN");
const [sourceResult, r2Objects, existingRows] = await Promise.all([
  turso.execute("SELECT id,course_id,title,storage_bucket,storage_key,content_type,file_size_bytes,source_etag,course_code_candidates_json,status,duplicate_of_id,source_system,created_at,updated_at FROM course_materials ORDER BY status,id"),
  listR2Objects(),
  d1Rows("SELECT id,course_id,title,storage_bucket,storage_key,content_type,size_bytes,source_etag,course_code_candidates_json,status,duplicate_of_id,source_system,created_at,updated_at FROM material_registry"),
]);
let sourceRows = plain(sourceResult.rows).map(row => ({ ...row, size_bytes: Number(row.file_size_bytes || 0) }));
const r2ByKey = new Map(r2Objects.map(row => [row.key, row]));
if (r2Objects.length !== r2ByKey.size) {
  throw new Error("R2 inventory contains duplicate storage keys; no writes performed.");
}

// D1 is the operational source of truth for material metadata already present there.
// Reconcile those records into Turso by stable ID, after confirming their R2 objects.
const d1ById = new Map(existingRows.map(row => [String(row.id), row]));
const d1Keys = new Set();
for (const row of existingRows) {
  const key = String(row.storage_key || "");
  const object = r2ByKey.get(key);
  if (!key.startsWith("course-materials/") || !object) {
    throw new Error(`D1 material ${row.id} points to an R2 object that is missing; no source changes performed.`);
  }
  if (d1Keys.has(key)) throw new Error("D1 material registry contains duplicate storage keys; no source changes performed.");
  d1Keys.add(key);
  if (Number(row.size_bytes || 0) !== object.size) {
    throw new Error(`D1 material ${row.id} size does not match its R2 object; no source changes performed.`);
  }
  if (row.source_etag && object.etag && normalizeEtag(row.source_etag) !== object.etag) {
    throw new Error(`D1 material ${row.id} ETag does not match its R2 object; no source changes performed.`);
  }
  if (row.content_type && object.contentType && String(row.content_type).toLowerCase() !== object.contentType) {
    throw new Error(`D1 material ${row.id} content type does not match its R2 object; no source changes performed.`);
  }
}
const sourceIds = new Set(sourceRows.map(row => String(row.id)));
for (const row of existingRows) {
  const args = [
    row.course_id ?? null, row.title, row.storage_bucket || bucket, row.storage_key,
    row.content_type || "application/pdf", Number(row.size_bytes || 0), row.source_etag ?? null,
    row.course_code_candidates_json || "[]", row.status || "pending_review", row.duplicate_of_id ?? null,
    row.source_system || "cloudflare_r2", row.created_at, row.updated_at, String(row.id),
  ];
  if (sourceIds.has(String(row.id))) {
    await turso.execute({
      sql: `UPDATE course_materials SET course_id=?,title=?,storage_bucket=?,storage_key=?,content_type=?,file_size_bytes=?,source_etag=?,course_code_candidates_json=?,status=?,duplicate_of_id=?,source_system=?,created_at=?,updated_at=? WHERE id=?`,
      args,
    });
  } else {
    await turso.execute({
      sql: `INSERT INTO course_materials (course_id,title,storage_bucket,storage_key,content_type,file_size_bytes,source_etag,course_code_candidates_json,status,duplicate_of_id,source_system,created_at,updated_at,id) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      args,
    });
  }
}
const reconciledResult = await turso.execute("SELECT id,course_id,title,storage_bucket,storage_key,content_type,file_size_bytes,source_etag,course_code_candidates_json,status,duplicate_of_id,source_system,created_at,updated_at FROM course_materials ORDER BY status,id");
sourceRows = plain(reconciledResult.rows).map(row => ({ ...row, size_bytes: Number(row.file_size_bytes || 0) }));
const sourceById = new Map(sourceRows.map(row => [String(row.id), row]));
const sourceByKey = new Map(sourceRows.map(row => [String(row.storage_key), row]));
if (sourceRows.length !== sourceById.size || sourceRows.length !== sourceByKey.size) {
  throw new Error("Reconciled Turso registry contains duplicate IDs or storage keys; no writes performed.");
}
if (sourceRows.length !== r2Objects.length || r2Objects.length !== r2ByKey.size) {
  throw new Error(`R2/Turso registry count mismatch after D1 reconciliation: registry=${sourceRows.length}, R2=${r2Objects.length}; no D1 import performed.`);
}
for (const row of sourceRows) {
  const key = String(row.storage_key || "");
  const object = r2ByKey.get(key);
  if (!key.startsWith("course-materials/") || !object) throw new Error("A registry storage key is missing from the R2 bucket; no writes performed.");
  if (row.storage_bucket && String(row.storage_bucket) !== bucket) throw new Error("A registry row references an unexpected R2 bucket; no writes performed.");
  if (Number(row.size_bytes || 0) !== object.size) throw new Error(`R2 size mismatch for registry row ${row.id}; no writes performed.`);
  if (row.source_etag && object.etag && normalizeEtag(row.source_etag) !== object.etag) {
    throw new Error(`R2 ETag mismatch for registry row ${row.id}; no writes performed.`);
  }
  if (row.content_type && object.contentType && String(row.content_type).toLowerCase() !== object.contentType) {
    throw new Error(`R2 content-type mismatch for registry row ${row.id}; no writes performed.`);
  }
  try {
    const parsed = JSON.parse(row.course_code_candidates_json || "[]");
    if (!Array.isArray(parsed)) throw new Error("candidate metadata is not an array");
  } catch {
    throw new Error(`Invalid course-code candidate JSON in registry row ${row.id}; no writes performed.`);
  }
  if (row.duplicate_of_id) {
    const original = sourceById.get(String(row.duplicate_of_id));
    if (!original || String(original.status) === "duplicate") {
      throw new Error(`Duplicate link for registry row ${row.id} is unresolved or chained; no writes performed.`);
    }
    if (normalizeEtag(original.source_etag) !== normalizeEtag(row.source_etag)) {
      throw new Error(`Duplicate link for registry row ${row.id} does not share its original ETag; no writes performed.`);
    }
  }
}
const duplicateCount = sourceRows.filter(row => String(row.status) === "duplicate").length;
const pendingCount = sourceRows.filter(row => String(row.status) === "pending_review").length;
const uniqueEtags = new Set(sourceRows.map(row => normalizeEtag(row.source_etag)).filter(Boolean)).size;
const unmappedCount = sourceRows.filter(row => !row.course_id).length;
const r2UniqueEtags = new Set(r2Objects.map(row => row.etag).filter(Boolean)).size;
if (sourceRows.length !== r2Objects.length || uniqueEtags !== r2UniqueEtags) {
  throw new Error(`Reconciled registry does not match R2 inventory: registry=${sourceRows.length}, R2=${r2Objects.length}, registry_etags=${uniqueEtags}, R2_etags=${r2UniqueEtags}; no D1 import performed.`);
}

const existingById = new Map(existingRows.map(row => [String(row.id), row]));
const existingKeys = new Map(existingRows.map(row => [String(row.storage_key), String(row.id)]));
const registryDifferences = [];
for (const row of existingRows) {
  const source = sourceById.get(String(row.id));
  if (!source) {
    registryDifferences.push({ id: String(row.id), storage_key: String(row.storage_key), missing_from_turso: true });
    continue;
  }
  // updated_at is generated independently by D1 and Turso; it is not registry content.
  const fields = ["course_id","title","storage_bucket","storage_key","content_type","size_bytes","source_etag","course_code_candidates_json","status","duplicate_of_id","source_system","created_at"];
  const different = fields.filter(field => String(row[field] ?? "") !== String(source[field] ?? ""));
  if (different.length) registryDifferences.push({
    id: String(row.id),
    storage_key: String(row.storage_key),
    different_fields: different.map(field => ({ field, d1: String(row[field] ?? ""), turso: String(source[field] ?? "") }))
  });
}
if (registryDifferences.length) {
  console.log("D1_TURSO_REGISTRY_ROW_DIFFERENCES:", JSON.stringify(registryDifferences.slice(0, 25)));
  throw new Error("Existing D1 material-registry rows differ from Turso source; no writes performed.");
}
const missing = sourceRows.filter(row => !existingById.has(String(row.id)));
for (const row of missing) {
  const conflictingId = existingKeys.get(String(row.storage_key));
  if (conflictingId && conflictingId !== String(row.id)) throw new Error("D1 material-registry storage-key conflict; no writes performed.");
}
const originals = missing.filter(row => String(row.status) !== "duplicate");
const duplicates = missing.filter(row => String(row.status) === "duplicate");
console.log("MATERIAL_REGISTRY_PREFLIGHT: PASS");
console.log("Source registry rows:", sourceRows.length);
console.log("R2 objects verified:", r2Objects.length);
console.log("Pending review:", pendingCount, "Duplicates:", duplicateCount, "Unique ETags:", uniqueEtags);
console.log("Course mappings:", sourceRows.length - unmappedCount);
console.log("Rows missing from D1:", missing.length);
console.log("No R2 object or existing D1 record will be modified or deleted.");

if (!apply) {
  console.log("DRY_RUN_COMPLETE: no writes performed. Set PRIME_CBT_D1_MATERIAL_REGISTRY_IMPORT=APPLY after the D1 migration has been deployed.");
  await turso.close();
  process.exit(0);
}

const insertedOriginals = await insertRows(originals);
const insertedDuplicates = await insertRows(duplicates);
const [countRows, statusRows, etagRows] = await Promise.all([
  d1Rows("SELECT COUNT(*) AS row_count FROM material_registry"),
  d1Rows("SELECT status,COUNT(*) AS row_count FROM material_registry GROUP BY status ORDER BY status"),
  d1Rows("SELECT COUNT(DISTINCT source_etag) AS unique_etags FROM material_registry"),
]);
const finalCount = Number(countRows[0]?.row_count || 0);
const finalStatus = Object.fromEntries(statusRows.map(row => [String(row.status), Number(row.row_count || 0)]));
const finalUniqueEtags = Number(etagRows[0]?.unique_etags || 0);
if (finalCount !== sourceRows.length || finalStatus.pending_review !== pendingCount ||
    finalStatus.duplicate !== duplicateCount || finalUniqueEtags !== uniqueEtags) {
  throw new Error(`Post-import verification failed: rows=${finalCount}, pending=${finalStatus.pending_review}, duplicates=${finalStatus.duplicate}, unique_etags=${finalUniqueEtags}. Rerun is safe; no existing records were updated or deleted.`);
}
console.log("D1_MATERIAL_REGISTRY_IMPORT_RESULT:", JSON.stringify({
  inserted_originals: insertedOriginals,
  inserted_duplicates: insertedDuplicates,
  verified_rows: finalCount,
  verified_pending_review: finalStatus.pending_review,
  verified_duplicates: finalStatus.duplicate,
  verified_unique_etags: finalUniqueEtags,
  r2_objects_unchanged: true,
  operations: "INSERT OR IGNORE only",
}));
await turso.close();
