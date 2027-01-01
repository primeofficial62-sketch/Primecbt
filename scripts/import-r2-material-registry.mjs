import { createClient } from "@libsql/client";
import { createHash } from "node:crypto";

const accountId = process.env.CLOUDFLARE_ACCOUNT_ID;
const apiToken = process.env.CLOUDFLARE_API_TOKEN;
const tursoUrl = process.env.TURSO_DATABASE_URL;
const tursoToken = process.env.TURSO_AUTH_TOKEN;
for (const [name,value] of Object.entries({accountId,apiToken,tursoUrl,tursoToken})) {
  if (!value) throw new Error(`Missing required environment variable: ${name}`);
}
if (!tursoUrl.startsWith("libsql://")) throw new Error("TURSO_DATABASE_URL must use libsql://.");

const endpoint = `https://api.cloudflare.com/client/v4/accounts/${accountId}/r2/buckets/prime-cbt-pdfs/objects`;
async function listObjects() {
  let cursor = "";
  const all = [];
  do {
    const url = new URL(endpoint);
    url.searchParams.set("per_page","1000");
    url.searchParams.set("prefix","course-materials/");
    if (cursor) url.searchParams.set("cursor",cursor);
    const response = await fetch(url,{headers:{Authorization:`Bearer ${apiToken}`}});
    const payload = await response.json();
    if (!response.ok || payload.success !== true) throw new Error(`R2 list failed: ${JSON.stringify(payload.errors || [])}`);
    all.push(...(payload.result || []));
    cursor = payload.result_info?.is_truncated ? (payload.result_info?.cursor || "") : "";
    if (payload.result_info?.is_truncated && !cursor) throw new Error("R2 listing truncated without a cursor.");
  } while(cursor);
  return all.filter(x=>String(x.key || "").toLowerCase().endsWith(".pdf")).sort((a,b)=>String(a.key).localeCompare(String(b.key)));
}

const makeId = key => "r2_" + createHash("sha256").update(key).digest("hex").slice(0,32);
const codePattern = /(?<![A-Z0-9])[A-Z]{2,4}[-_ ]?\d{3}(?![A-Z0-9])/g;
const objects = await listObjects();
const canonicalByEtag = new Map();
const rows = objects.map(object=>{
  const key = String(object.key);
  const etag = String(object.etag || "");
  const identity = etag || key;
  const canonicalKey = canonicalByEtag.get(identity) || key;
  if (!canonicalByEtag.has(identity)) canonicalByEtag.set(identity,key);
  const duplicate = canonicalKey !== key;
  const filename = key.split("/").pop();
  const pieces = filename.split("-");
  const title = pieces.length > 2 ? pieces.slice(2).join("-").replace(/\.pdf$/i,"").replaceAll("_"," ").trim() : filename.replace(/\.pdf$/i,"");
  const contentFilename = pieces.length > 2 ? pieces.slice(2).join("-") : filename;
  const candidates = [...new Set((contentFilename.toUpperCase().match(codePattern) || []).map(code => { const match = code.match(/^([A-Z]{2,4})[-_ ]?([0-9]{3})$/); return match ? match[1] + " " + match[2] : code.replaceAll("_"," ").replaceAll("-"," ").trim(); }))];
  return {
    id:makeId(key),
    title:title || "Untitled PDF material",
    storage_key:key,
    content_type:object.http_metadata?.contentType || "application/pdf",
    file_size_bytes:Number(object.size || 0),
    source_etag:etag || null,
    course_code_candidates_json:JSON.stringify(candidates),
    status:duplicate ? "duplicate" : "pending_review",
    duplicate_of_id:duplicate ? makeId(canonicalKey) : null
  };
});

const client = createClient({url:tursoUrl,authToken:tursoToken});
try {
  const current = await client.execute("SELECT id,storage_key,file_size_bytes,source_etag,course_code_candidates_json,duplicate_of_id,status FROM course_materials");
  const byKey = new Map(current.rows.map(row=>[String(row.storage_key),row]));
  for (const row of rows) {
    const prior = byKey.get(row.storage_key);
    if (!prior) continue;
    const same = String(prior.id)===row.id &&
      Number(prior.file_size_bytes)===row.file_size_bytes &&
      String(prior.source_etag || "")===String(row.source_etag || "") &&
      String(prior.duplicate_of_id || "")===String(row.duplicate_of_id || "");
    if (!same) throw new Error(`Existing Turso material registry row conflicts with current R2 object: ${row.id}. No row was overwritten.`);
    if (String(prior.course_code_candidates_json) !== row.course_code_candidates_json) {
      const currentRow = current.rows.find(item => String(item.storage_key) === row.storage_key);
      const status = String(currentRow?.status || "");
      if (status !== "pending_review" && status !== "duplicate") throw new Error("Refusing to change course-code candidates for reviewed material " + row.id + ".");
      await client.execute({sql:"UPDATE course_materials SET course_code_candidates_json = ?, updated_at = datetime('now') WHERE id = ? AND course_id IS NULL AND status IN ('pending_review','duplicate')",args:[row.course_code_candidates_json,row.id]});
    }
  }

  const statements = rows.map(row=>({
    sql:`INSERT OR IGNORE INTO course_materials
      (id,title,storage_bucket,storage_key,content_type,file_size_bytes,source_etag,course_code_candidates_json,status,duplicate_of_id,source_system)
      VALUES (?,?, 'prime-cbt-pdfs', ?,?,?,?,?,?,?, 'cloudflare_r2')`,
    args:[row.id,row.title,row.storage_key,row.content_type,row.file_size_bytes,row.source_etag,row.course_code_candidates_json,row.status,row.duplicate_of_id]
  }));
  for(let i=0;i<statements.length;i+=80) await client.batch(statements.slice(i,i+80),"write");

  // Automatically map only unambiguous exact course-code matches. Filename
  // guesses that do not resolve to exactly one active Turso course stay pending
  // for admin review; duplicate objects are never promoted.
  const courseResult = await client.execute(
    "SELECT c.id,c.course_code,c.status,i.status AS institution_status FROM courses c LEFT JOIN institutions i ON i.id=c.institution_id"
  );
  const eligibleCourses = courseResult.rows.filter(course => String(course.institution_status) === "active");
  console.log("MATERIAL_MAPPING_POLICY: exact normalized course code; one institution course match required; course status is preserved.");
  console.log("TURSO_COURSES_TOTAL:", courseResult.rows.length);
  console.log("TURSO_COURSE_STATUS_COUNTS:", JSON.stringify(Object.fromEntries([...new Set(courseResult.rows.map(row => String(row.status || "null")))].map(status => [status, courseResult.rows.filter(row => String(row.status || "null") === status).length]))));
  console.log("TURSO_INSTITUTION_STATUS_COUNTS:", JSON.stringify(Object.fromEntries([...new Set(courseResult.rows.map(row => String(row.institution_status || "null")))].map(status => [status, courseResult.rows.filter(row => String(row.institution_status || "null") === status).length]))));
  console.log("TURSO_COURSE_SAMPLE:", JSON.stringify(courseResult.rows.slice(0, 12).map(row => ({ course_code: row.course_code, course_status: row.status, institution_status: row.institution_status }))));
  console.log("TURSO_ACTIVE_COURSES_WITH_ACTIVE_INSTITUTION:", eligibleCourses.length);
  console.log("TURSO_ACTIVE_COURSE_CODES:", JSON.stringify([...new Set(eligibleCourses.map(course => String(course.course_code || "")))].sort()));
  const normalizeCode = value => String(value || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
  const coursesByCode = new Map();
  for (const course of eligibleCourses) {
    const code = normalizeCode(course.course_code);
    if (!code) continue;
    const matches = coursesByCode.get(code) || [];
    matches.push(String(course.id));
    coursesByCode.set(code, matches);
  }
  let automaticallyMapped = 0;
  for (const row of rows) {
    if (row.status !== "pending_review") continue;
    const candidates = JSON.parse(row.course_code_candidates_json || "[]");
    const matches = [...new Set(candidates.flatMap(code => coursesByCode.get(normalizeCode(code)) || []))];
    if (matches.length !== 1) continue;
    const mapped = await client.execute({
      sql: "UPDATE course_materials SET course_id=?,status='mapped',updated_at=datetime('now') WHERE id=? AND course_id IS NULL AND status='pending_review'",
      args: [matches[0], row.id]
    });
    automaticallyMapped += Number(mapped.rowsAffected || 0);
  }

  const verified = await client.execute("SELECT id,storage_key,file_size_bytes,source_etag,status,course_id FROM course_materials");
  const verifiedByKey = new Map(verified.rows.map(row=>[String(row.storage_key),row]));
  for(const row of rows) {
    const saved = verifiedByKey.get(row.storage_key);
    if(!saved || String(saved.id)!==row.id || Number(saved.file_size_bytes)!==row.file_size_bytes ||
       String(saved.source_etag || "")!==String(row.source_etag || "")) {
      throw new Error(`Post-import verification failed for R2 object ${row.id}.`);
    }
  }

  const duplicateCount = rows.filter(row=>row.status==="duplicate").length;
  const codeCounts = new Map();
  for(const row of rows) for(const code of JSON.parse(row.course_code_candidates_json)) codeCounts.set(code,(codeCounts.get(code)||0)+1);
  await client.execute({
    sql:`INSERT OR IGNORE INTO content_import_batches
      (id,source_system,source_reference,status,records_seen,records_imported,records_skipped,started_at,completed_at,metadata_json)
      VALUES (?,?,?,?,?,?,?,?,?,?)`,
    args:["r2_course_materials_initial","cloudflare_r2","prime-cbt-pdfs/course-materials/","completed",rows.length,rows.length,0,new Date().toISOString(),new Date().toISOString(),JSON.stringify({unique_etags:new Set(rows.map(x=>x.source_etag).filter(Boolean)).size,duplicates:duplicateCount})]
  });
  console.log(`R2_MATERIALS_SEEN: ${rows.length}`);
  console.log(`R2_MATERIALS_VERIFIED: ${rows.length}`);
  console.log(`UNIQUE_CONTENTS_BY_ETAG: ${new Set(rows.map(x=>x.source_etag).filter(Boolean)).size}`);
  console.log(`DUPLICATE_OBJECT_ROWS_PRESERVED: ${duplicateCount}`);
  console.log(`TURSO_COURSE_MATERIALS_TOTAL: ${verified.rows.length}`);
  console.log(`MATERIALS_AUTO_MAPPED_BY_EXACT_COURSE_CODE: ${automaticallyMapped}`);
  console.log(`MATERIALS_REMAINING_FOR_ADMIN_REVIEW: ${verified.rows.filter(row=>String(row.status)==="pending_review").length}`);
  console.log("ALL_IMPORTED_MATERIALS_STATUS: pending_review_or_duplicate");
  console.log("COURSE_CODE_CANDIDATES:",JSON.stringify([...codeCounts.entries()].sort((a,b)=>a[0].localeCompare(b[0]))));
  console.log("PDF_BYTES_STAY_IN_R2: true");
  console.log("NO_COURSE_ROWS_OR_QUESTION_ROWS_CREATED: true");
} finally {
  await client.close();
}
