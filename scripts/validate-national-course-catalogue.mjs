import { readFile, mkdir, writeFile } from "node:fs/promises";

const backupPath = process.env.ACADEMIC_BACKUP_PATH || "backups/academic-catalogue/prime-cbt-academic-content.json";
const outputPath = process.env.NATIONAL_CATALOGUE_REPORT_PATH || "artifacts/national-course-catalogue-coverage.json";
const backup = JSON.parse(await readFile(backupPath, "utf8"));
const institutions = backup.tables?.institutions;
const courses = backup.tables?.courses;
if (!Array.isArray(institutions) || !Array.isArray(courses)) {
  throw new Error("Academic backup must contain institutions and courses arrays.");
}
const norm = value => String(value || "").trim().toLowerCase();
const byInstitution = new Map(institutions.map(row => [String(row.id), []]));
for (const course of courses) {
  if (byInstitution.has(String(course.institution_id))) byInstitution.get(String(course.institution_id)).push(course);
}
const institutionCoverage = institutions.map(institution => {
  const rows = byInstitution.get(String(institution.id)) || [];
  const verified = rows.filter(course => {
    let metadata = {};
    try { metadata = JSON.parse(course.metadata_json || "{}"); } catch {}
    return metadata.official_scope_verified === true &&
      typeof metadata.official_scope_source === "string" &&
      /^https:\/\//i.test(metadata.official_scope_source);
  });
  return {
    institution_id: String(institution.id),
    institution_name: String(institution.name || ""),
    course_rows: rows.length,
    official_scope_verified_courses: verified.length,
    coverage: rows.length ? (verified.length ? "partial_verified" : "unverified_course_rows") : "missing_course_catalogue"
  };
});
const courseRows = courses.map(course => {
  let metadata = {};
  try { metadata = JSON.parse(course.metadata_json || "{}"); } catch {}
  const placeholder = /title pending academic verification/i.test(String(course.title || ""));
  return {
    institution_id: String(course.institution_id || ""),
    course_code: String(course.course_code || ""),
    title: String(course.title || ""),
    placeholder_title: placeholder,
    official_scope_verified: metadata.official_scope_verified === true,
    official_scope_source_present: typeof metadata.official_scope_source === "string" && /^https:\/\//i.test(metadata.official_scope_source),
    official_level_code: metadata.official_level_code || null,
    official_programme_scope_present: Boolean(metadata.official_programme_scope)
  };
});
const covered = institutionCoverage.filter(row => row.course_rows > 0).length;
const fullyVerified = institutionCoverage.filter(row => row.course_rows > 0 && row.official_scope_verified_courses === row.course_rows).length;
const report = {
  generated_at: new Date().toISOString(),
  mode: "GITHUB_BACKUP_SNAPSHOT_AUDIT_NO_DATABASE_WRITES",
  source_snapshot: backupPath,
  source_snapshot_counts: backup.record_counts || {},
  institutions: institutions.length,
  institutions_with_any_course_rows: covered,
  institutions_without_course_rows: institutions.length - covered,
  institutions_with_all_courses_officially_scope_verified: fullyVerified,
  course_rows: courses.length,
  officially_scope_verified_course_rows: courseRows.filter(row => row.official_scope_verified && row.official_scope_source_present).length,
  placeholder_course_titles: courseRows.filter(row => row.placeholder_title).length,
  course_rows_missing_official_level_or_programme_evidence: courseRows.filter(row => !row.official_level_code || !row.official_programme_scope_present).length,
  national_course_catalogue_complete: covered === institutions.length && fullyVerified === institutions.length &&
    courseRows.every(row => row.official_scope_verified && row.official_scope_source_present && !row.placeholder_title && row.official_level_code && row.official_programme_scope_present),
  institutions_missing_course_catalogues: institutionCoverage.filter(row => row.course_rows === 0),
  institution_coverage: institutionCoverage,
  course_review_rows: courseRows
};
await mkdir("artifacts", { recursive: true });
await writeFile(outputPath, JSON.stringify(report, null, 2));
console.log("NATIONAL_COURSE_CATALOGUE_REPORT:", outputPath);
console.log("NATIONAL_COURSE_CATALOGUE_SUMMARY:", JSON.stringify({
  institutions: report.institutions,
  institutions_with_any_course_rows: report.institutions_with_any_course_rows,
  institutions_without_course_rows: report.institutions_without_course_rows,
  institutions_with_all_courses_officially_scope_verified: report.institutions_with_all_courses_officially_scope_verified,
  course_rows: report.course_rows,
  officially_scope_verified_course_rows: report.officially_scope_verified_course_rows,
  placeholder_course_titles: report.placeholder_course_titles,
  course_rows_missing_official_level_or_programme_evidence: report.course_rows_missing_official_level_or_programme_evidence,
  national_course_catalogue_complete: report.national_course_catalogue_complete
}));
