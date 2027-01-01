// Read-only operational and academic inventory; includes current question publication counts.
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
    console.log("D1_COMPLETE_TABLE_ROW_COUNTS:");
    for (const table of rows.map(row => String(row.name)).filter(name => !name.startsWith("sqlite_") && !name.startsWith("d1_") && !name.startsWith("_cf_") && !name.startsWith("cf_"))) {
      try {
        const result = await query(`SELECT COUNT(*) AS row_count FROM "${table.replace(/"/g, '""')}"`);
        console.log(`D1_TABLE.${table}:`, Number(result[0]?.row_count || 0));
      } catch (error) {
        // D1 exposes some internal/managed tables in sqlite_master that cannot
        // be queried through the public D1 query API. Report and continue so
        // the Turso comparison and remaining read-only checks still run.
        console.log(`D1_TABLE.${table}: COUNT_UNAVAILABLE (${error?.message || String(error)})`);
      }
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

async function auditDirectoryIdParity() {
  const specs = {
    institutions: {
      d1: "id,name,slug", turso: "id,name,slug", key: row => String(row.id),
      fields: ["id","name","slug"],
    },
    faculties: {
      d1: "id,institution_id,name,slug", turso: "id,institution_id,name,slug", key: row => String(row.id),
      fields: ["institution_id","name","slug"],
    },
    departments: {
      d1: "id,institution_id,faculty_id,name,slug", turso: "id,institution_id,faculty_id,name,slug", key: row => String(row.id),
      fields: ["institution_id","faculty_id","name","slug"],
    },
    programmes: {
      d1: "id,institution_id,department_id,name,slug,status", turso: "id,institution_id,department_id,name,slug,status",
      key: row => String(row.institution_id) + "|" + String(row.slug),
      fields: ["department_id","name","slug","status"],
    },
    academic_levels: {
      d1: "id,institution_id,name,sort_order", turso: "id,institution_id,level_name AS name,sort_order",
      key: row => String(row.institution_id) + "|" + String(row.name),
      fields: ["name","sort_order"],
    },
  };
  const d1 = {}, remote = {}, parity = {};
  for (const [table, spec] of Object.entries(specs)) {
    d1[table] = await d1Query(`SELECT ${spec.d1} FROM "${table}"`);
    const result = await turso.execute(`SELECT ${spec.turso} FROM "${table}"`);
    remote[table] = result.rows.map(row => Object.fromEntries(Object.entries(row)));
    const d1ByKey = new Map(d1[table].map(row => [spec.key(row), row]));
    const tursoByKey = new Map(remote[table].map(row => [spec.key(row), row]));
    const commonKeys = [...d1ByKey.keys()].filter(key => tursoByKey.has(key));
    const mismatches = commonKeys.filter(key => spec.fields.some(field =>
      String(d1ByKey.get(key)[field] ?? "") !== String(tursoByKey.get(key)[field] ?? "")
    ));
    const missingRows = remote[table].filter(row => !d1ByKey.has(spec.key(row)));
    const d1SlugKeys = new Set(d1[table].filter(row => row.institution_id && row.slug)
      .map(row => String(row.institution_id) + "|" + String(row.slug)));
    const slugConflicts = table === "faculties" || table === "departments"
      ? missingRows.filter(row => d1SlugKeys.has(String(row.institution_id) + "|" + String(row.slug))).length
      : 0;
    parity[table] = {
      d1_count: d1[table].length,
      turso_count: remote[table].length,
      shared_keys: commonKeys.length,
      missing_in_d1: missingRows.length,
      missing_in_turso: d1[table].filter(row => !tursoByKey.has(spec.key(row))).length,
      shared_field_mismatches: mismatches.length,
      shared_id_mismatches: commonKeys.filter(key => String(d1ByKey.get(key).id) !== String(tursoByKey.get(key).id)).length,
      d1_unique_slug_conflicts: slugConflicts,
    };
  }
  const d1InstitutionIds = new Set(d1.institutions.map(row => String(row.id)));
  const d1FacultyIds = new Set(d1.faculties.map(row => String(row.id)));
  const d1DepartmentIds = new Set(d1.departments.map(row => String(row.id)));
  const tursoFacultyIds = new Set(remote.faculties.map(row => String(row.id)));
  const tursoDepartmentIds = new Set(remote.departments.map(row => String(row.id)));
  const refs = {
    turso_faculties_missing_d1_institution: remote.faculties.filter(row => !d1InstitutionIds.has(String(row.institution_id))).length,
    turso_departments_missing_d1_institution: remote.departments.filter(row => !d1InstitutionIds.has(String(row.institution_id))).length,
    turso_departments_missing_turso_faculty: remote.departments.filter(row => row.faculty_id && !tursoFacultyIds.has(String(row.faculty_id))).length,
    d1_faculties_missing_d1_institution: d1.faculties.filter(row => !d1InstitutionIds.has(String(row.institution_id))).length,
    d1_departments_missing_d1_institution: d1.departments.filter(row => !d1InstitutionIds.has(String(row.institution_id))).length,
    d1_departments_missing_d1_faculty: d1.departments.filter(row => row.faculty_id && !d1FacultyIds.has(String(row.faculty_id))).length,
    d1_programmes_missing_d1_department: d1.programmes.filter(row => !d1DepartmentIds.has(String(row.department_id))).length,
    d1_programmes_missing_turso_department: d1.programmes.filter(row => !tursoDepartmentIds.has(String(row.department_id))).length,
    turso_programmes_missing_turso_department: remote.programmes.filter(row => !tursoDepartmentIds.has(String(row.department_id))).length,
  };
  const mappingResult = await turso.execute("SELECT source_table,COUNT(*) AS mapping_count FROM content_external_ids WHERE source_system='repo_static_academics' AND target_table=source_table GROUP BY source_table");
  const mappingCounts = Object.fromEntries(mappingResult.rows.map(row => [String(row.source_table), Number(row.mapping_count || 0)]));
  const mappingCoverage = {
    faculty_mappings: mappingCounts.faculties || 0,
    faculty_rows_missing_in_d1: parity.faculties.missing_in_d1,
    department_mappings: mappingCounts.departments || 0,
    department_rows_missing_in_d1: parity.departments.missing_in_d1,
  };
  const mappingCountsWithinCatalogue =
    mappingCoverage.faculty_mappings <= parity.faculties.turso_count &&
    mappingCoverage.department_mappings <= parity.departments.turso_count;
  const pass = mappingCountsWithinCatalogue &&
    parity.institutions.missing_in_d1 === 0 && parity.institutions.missing_in_turso === 0 && parity.institutions.shared_field_mismatches === 0 &&
    parity.faculties.missing_in_turso === 0 && parity.departments.missing_in_turso === 0 &&
    parity.faculties.shared_field_mismatches === 0 && parity.departments.shared_field_mismatches === 0 &&
    parity.faculties.d1_unique_slug_conflicts === 0 && parity.departments.d1_unique_slug_conflicts === 0 &&
    parity.programmes.missing_in_d1 === 0 && parity.programmes.missing_in_turso === 0 && parity.programmes.shared_field_mismatches === 0 &&
    parity.academic_levels.missing_in_turso === 0 && parity.academic_levels.shared_field_mismatches === 0 &&
    Object.values(refs).every(value => value === 0);
  console.log("DIRECTORY_ID_PARITY:", JSON.stringify(parity));
  console.log("DIRECTORY_FOREIGN_KEY_PREFLIGHT:", JSON.stringify(refs));
  console.log("DIRECTORY_EXTERNAL_MAPPING_COVERAGE:", JSON.stringify(mappingCoverage));
  console.log("DIRECTORY_EXTERNAL_MAPPING_COUNTS_WITHIN_CATALOGUE:", mappingCountsWithinCatalogue);
  console.log("DIRECTORY_BACKFILL_PREFLIGHT:", pass ? "PASS" : "REVIEW_REQUIRED");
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
        return null;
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
    return objectManifest;
  } catch (error) {
    console.log("R2 course-material inventory unavailable:", error?.message || String(error));
    return null;
  }
}

const turso = createClient({ url: tursoUrl, authToken: tursoToken });
try {
  await audit("Cloudflare D1", d1Query);
  const r2Manifest = await auditR2MaterialInventory();
  await audit("Turso", async sql => {
    const result = await turso.execute(sql);
    return result.rows.map(row => Object.fromEntries(Object.entries(row)));
  });
  await auditDirectoryParity();
  await auditDirectoryIdParity();
  const levelCoverage = await turso.execute(`
    SELECT SUM(per_institution) AS total_levels,
           COUNT(*) AS institutions_with_levels,
           SUM(CASE WHEN per_institution <> 6 THEN 1 ELSE 0 END) AS institutions_with_incomplete_levels
    FROM (
      SELECT institution_id, COUNT(DISTINCT level_code) AS per_institution
      FROM academic_levels
      GROUP BY institution_id
    )
  `);
  const courseStatuses = await turso.execute("SELECT status,COUNT(*) AS row_count FROM courses GROUP BY status ORDER BY status");
  const offeringCount = await turso.execute("SELECT COUNT(*) AS row_count FROM course_offerings");
  const d1CourseStatuses = await d1Query("SELECT status,COUNT(*) AS row_count FROM courses GROUP BY status ORDER BY status");
  const d1CourseMapping = await d1Query("SELECT COUNT(*) AS total, SUM(CASE WHEN department_id IS NOT NULL THEN 1 ELSE 0 END) AS department_mapped FROM courses");
  const questionStatuses = await turso.execute("SELECT status,COUNT(*) AS row_count FROM questions GROUP BY status ORDER BY status");
  const questionSetStatuses = await turso.execute("SELECT status,COUNT(*) AS row_count FROM question_sets GROUP BY status ORDER BY status");
  const questionCountsByCourse = await turso.execute("SELECT c.course_code,COUNT(q.id) AS question_count FROM courses c LEFT JOIN questions q ON q.course_id=c.id GROUP BY c.id,c.course_code HAVING COUNT(q.id)>0 ORDER BY c.course_code");
  const topicReadiness = await turso.execute(`
    SELECT c.course_code,
      (SELECT COUNT(*) FROM course_topics t WHERE t.course_id=c.id) AS topics_total,
      (SELECT COUNT(*) FROM course_topics t WHERE t.course_id=c.id AND t.status='published') AS topics_published,
      (SELECT COUNT(*) FROM topic_subtopics s JOIN course_topics t ON t.id=s.topic_id WHERE t.course_id=c.id) AS subtopics_total,
      (SELECT COUNT(*) FROM topic_subtopics s JOIN course_topics t ON t.id=s.topic_id WHERE t.course_id=c.id AND s.status='published' AND t.status='published') AS subtopics_published,
      (SELECT COUNT(DISTINCT q.id) FROM questions q JOIN question_set_items i ON i.question_id=q.id JOIN question_sets qs ON qs.id=i.question_set_id WHERE q.course_id=c.id AND q.status='published' AND qs.status='published') AS published_questions,
      (SELECT COUNT(DISTINCT q.id) FROM questions q JOIN question_set_items i ON i.question_id=q.id JOIN question_sets qs ON qs.id=i.question_set_id WHERE q.course_id=c.id AND q.status='published' AND qs.status='published' AND (q.topic_id IS NOT NULL OR qs.topic_id IS NOT NULL)) AS topic_mapped_questions
    FROM courses c ORDER BY c.course_code
  `);
  const materialStatuses = await turso.execute("SELECT status,COUNT(*) AS row_count FROM course_materials GROUP BY status ORDER BY status");
  const materialObjects = await turso.execute("SELECT id,storage_key,course_id,status FROM course_materials");
  const r2Keys = new Set((r2Manifest || []).map(item => String(item.key)));
  const mappedMaterials = materialObjects.rows.filter(row => String(row.status) === 'mapped');
  const linkedPendingReview = materialObjects.rows.filter(row => String(row.status) === 'pending_review' && row.course_id);
  const mappedMissingR2 = r2Manifest ? mappedMaterials.filter(row => !r2Keys.has(String(row.storage_key))).length : null;
  const mappedWithR2 = r2Manifest ? mappedMaterials.length - mappedMissingR2 : null;
  const linkedPendingMissingR2 = r2Manifest ? linkedPendingReview.filter(row => !r2Keys.has(String(row.storage_key))).length : null;
  const linkedPendingWithR2 = r2Manifest ? linkedPendingReview.length - linkedPendingMissingR2 : null;
  const pendingUnassigned = materialObjects.rows.filter(row => String(row.status) === 'pending_review' && !row.course_id).length;
  const questionBankReadiness = await turso.execute(`
    SELECT qs.status,COUNT(DISTINCT qs.id) AS sets,
      COUNT(DISTINCT i.question_id) AS questions_in_sets,
      COUNT(DISTINCT CASE WHEN q.status='published' AND q.correct_answer IS NOT NULL AND trim(q.correct_answer)<>'' THEN q.id END) AS published_answered_questions
    FROM question_sets qs LEFT JOIN question_set_items i ON i.question_set_id=qs.id
    LEFT JOIN questions q ON q.id=i.question_id AND q.course_id=qs.course_id
    GROUP BY qs.status ORDER BY qs.status
  `);
  console.log("TURSO_ACADEMIC_LEVEL_COVERAGE:", JSON.stringify(levelCoverage.rows.map(row => Object.fromEntries(Object.entries(row)))));
  console.log("D1_COURSE_STATUS_COUNTS:", JSON.stringify(d1CourseStatuses));
  console.log("D1_COURSE_DEPARTMENT_MAPPING:", JSON.stringify(d1CourseMapping));
  console.log("TURSO_COURSE_STATUS_COUNTS:", JSON.stringify(courseStatuses.rows.map(row => Object.fromEntries(Object.entries(row)))));
  console.log("TURSO_COURSE_OFFERINGS_TOTAL:", Number(offeringCount.rows[0]?.row_count || 0));
  console.log("TURSO_QUESTION_STATUS_COUNTS:", JSON.stringify(questionStatuses.rows.map(row => Object.fromEntries(Object.entries(row)))));
  console.log("TURSO_QUESTION_SET_STATUS_COUNTS:", JSON.stringify(questionSetStatuses.rows.map(row => Object.fromEntries(Object.entries(row)))));
  console.log("TURSO_QUESTIONS_BY_COURSE:", JSON.stringify(questionCountsByCourse.rows.map(row => Object.fromEntries(Object.entries(row)))));
  console.log("TURSO_TOPIC_SUBTOPIC_READINESS_BY_COURSE:", JSON.stringify(topicReadiness.rows.map(row => Object.fromEntries(Object.entries(row)))));
  console.log("TURSO_QUESTION_BANK_READINESS:", JSON.stringify(questionBankReadiness.rows.map(row => Object.fromEntries(Object.entries(row)))));
  console.log("TURSO_COURSE_MATERIALS_STATUS:", JSON.stringify(materialStatuses.rows.map(row => Object.fromEntries(Object.entries(row)))));
  console.log("R2_STUDENT_VISIBLE_MATERIALS_WITH_OBJECTS:", mappedWithR2);
  console.log("R2_STUDENT_VISIBLE_MATERIALS_MISSING_OBJECTS:", mappedMissingR2);
  console.log("R2_LINKED_PENDING_REVIEW_WITH_OBJECTS:", linkedPendingWithR2);
  console.log("R2_LINKED_PENDING_REVIEW_MISSING_OBJECTS:", linkedPendingMissingR2);
  console.log("TURSO_PENDING_REVIEW_UNASSIGNED_MATERIALS:", pendingUnassigned);
  console.log("\\nAUDIT_MODE: READ_ONLY");
  console.log("No INSERT, UPDATE, DELETE, schema changes, student rows, or record contents were requested.");
} finally {
  await turso.close();
}
