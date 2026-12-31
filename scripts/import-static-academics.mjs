import { createClient } from "@libsql/client";
import { readFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import vm from "node:vm";

const url = process.env.TURSO_DATABASE_URL;
const authToken = process.env.TURSO_AUTH_TOKEN;
if (!url || !url.startsWith("libsql://") || !authToken) throw new Error("Missing Turso credentials.");

const source = await readFile(new URL("../academics.js", import.meta.url), "utf8");
const context = {};
vm.runInNewContext(source + "\n;globalThis.__PRIME_ACADEMICS__ = SCHOOL_ACADEMICS;", context, {timeout:5000});
const catalogue = context.__PRIME_ACADEMICS__;
if (!catalogue || typeof catalogue !== "object") throw new Error("Could not load SCHOOL_ACADEMICS from academics.js.");

const normalize = value => String(value || "").toLowerCase().replace(/[^a-z0-9]/g,"");
const slugify = value => String(value || "").toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g,"-").replace(/^-+|-+$/g,"");
const stableId = (prefix,value) => prefix + createHash("sha256").update(value).digest("hex").slice(0,24);

const client = createClient({url,authToken});
try {
  const institutionResult = await client.execute("SELECT id,name,slug FROM institutions");
  const institutionMap = new Map(institutionResult.rows.map(row=>[normalize(row.name),{id:String(row.id),name:String(row.name),slug:String(row.slug)}]));
  const existingFacultyResult = await client.execute("SELECT id,institution_id,name,slug FROM faculties");
  const existingDepartmentResult = await client.execute("SELECT id,institution_id,faculty_id,name,slug FROM departments");
  const facultyByKey = new Map(existingFacultyResult.rows.map(row=>[String(row.institution_id)+"|"+String(row.slug),String(row.id)]));
  const departmentByKey = new Map(existingDepartmentResult.rows.map(row=>[String(row.institution_id)+"|"+String(row.slug),String(row.id)]));

  const facultyStatements = [];
  const departmentStatements = [];
  const externalIdStatements = [];
  const missingInstitutions = [];
  const seenFaculty = new Set();
  const seenDepartments = new Set();
  let matchedInstitutions = 0;
  let sourceFacultyCount = 0;
  let sourceDepartmentCount = 0;
  let newFacultyCount = 0;
  let newDepartmentCount = 0;

  for (const [institutionName, entry] of Object.entries(catalogue)) {
    const institution = institutionMap.get(normalize(institutionName));
    if (!institution) { missingInstitutions.push(institutionName); continue; }
    matchedInstitutions++;
    for (const unit of (entry.list || [])) {
      if (!unit || !unit.name) continue;
      sourceFacultyCount++;
      const facultyName = String(unit.name).trim();
      const facultySlug = slugify(facultyName);
      if (!facultySlug) continue;
      const facultyKey = institution.id + "|" + facultySlug;
      let facultyId = facultyByKey.get(facultyKey);
      if (!facultyId) {
        facultyId = stableId("fac_static_", facultyKey);
        facultyByKey.set(facultyKey,facultyId);
        facultyStatements.push({sql:"INSERT OR IGNORE INTO faculties (id,institution_id,name,slug) VALUES (?,?,?,?)",args:[facultyId,institution.id,facultyName,facultySlug]});
        externalIdStatements.push({sql:"INSERT OR IGNORE INTO content_external_ids (source_system,source_table,source_id,target_table,target_id) VALUES (?,?,?,?,?)",args:["repo_static_academics","faculties",institutionName+"::"+facultyName,"faculties",facultyId]});
        newFacultyCount++;
      }
      if (seenFaculty.has(facultyKey)) continue;
      seenFaculty.add(facultyKey);

      for (const rawDepartment of (unit.departments || [])) {
        const departmentName = String(rawDepartment || "").trim();
        if (!departmentName) continue;
        sourceDepartmentCount++;
        const departmentSlug = slugify(departmentName);
        if (!departmentSlug) continue;
        const departmentKey = institution.id + "|" + departmentSlug;
        if (seenDepartments.has(departmentKey)) continue;
        seenDepartments.add(departmentKey);
        if (departmentByKey.has(departmentKey)) continue;
        const departmentId = stableId("dep_static_", departmentKey);
        departmentByKey.set(departmentKey,departmentId);
        departmentStatements.push({sql:"INSERT OR IGNORE INTO departments (id,institution_id,faculty_id,name,slug) VALUES (?,?,?,?,?)",args:[departmentId,institution.id,facultyId,departmentName,departmentSlug]});
        externalIdStatements.push({sql:"INSERT OR IGNORE INTO content_external_ids (source_system,source_table,source_id,target_table,target_id) VALUES (?,?,?,?,?)",args:["repo_static_academics","departments",institutionName+"::"+facultyName+"::"+departmentName,"departments",departmentId]});
        newDepartmentCount++;
      }
    }
  }

  const statements = [...facultyStatements,...departmentStatements,...externalIdStatements];
  for(let i=0;i<statements.length;i+=80) await client.batch(statements.slice(i,i+80),"write");

  const facultyAfter = await client.execute("SELECT COUNT(*) AS n FROM faculties");
  const departmentAfter = await client.execute("SELECT COUNT(*) AS n FROM departments");
  await client.execute({
    sql:"INSERT OR IGNORE INTO content_import_batches (id,source_system,source_reference,status,records_seen,records_imported,records_skipped,started_at,completed_at,metadata_json) VALUES (?,?,?,?,?,?,?,?,?,?)",
    args:["static_academics_catalogue_v1","repo_static_academics","academics.js / SCHOOL_ACADEMICS","completed",sourceFacultyCount+sourceDepartmentCount,newFacultyCount+newDepartmentCount,missingInstitutions.length,new Date().toISOString(),new Date().toISOString(),JSON.stringify({matched_institutions:matchedInstitutions,unmatched_institutions:missingInstitutions.length})]
  });

  console.log("STATIC_INSTITUTIONS_IN_SOURCE:",Object.keys(catalogue).length);
  console.log("STATIC_INSTITUTIONS_MATCHED:",matchedInstitutions);
  console.log("STATIC_INSTITUTIONS_UNMATCHED:",missingInstitutions.length);
  console.log("SOURCE_FACULTY_UNITS:",sourceFacultyCount);
  console.log("SOURCE_DEPARTMENT_ENTRIES:",sourceDepartmentCount);
  console.log("NEW_FACULTIES_INSERTED:",newFacultyCount);
  console.log("NEW_DEPARTMENTS_INSERTED:",newDepartmentCount);
  console.log("TURSO_FACULTIES_TOTAL:",Number(facultyAfter.rows[0].n));
  console.log("TURSO_DEPARTMENTS_TOTAL:",Number(departmentAfter.rows[0].n));
  console.log("STUDENT_AND_PAYMENT_DATA_TOUCHED: false");
  if (missingInstitutions.length) console.log("UNMATCHED_INSTITUTION_SAMPLE:",JSON.stringify(missingInstitutions.slice(0,25)));
} finally {
  await client.close();
}
