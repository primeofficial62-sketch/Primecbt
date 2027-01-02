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
const codeNorm = value => String(value || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
const validLevelCode = value => /^(?:[1-6]00|ND\\s?(?:1|2|I|II)|HND\\s?(?:1|2|I|II)|NCE\\s?(?:1|2|3|I|II|III))$/i.test(String(value || "").trim());
const institutionIds = new Set(institutions.map(row => String(row.id)));
const duplicateInstitutionIds = institutions.length - institutionIds.size;
const coursesWithUnknownInstitution = courses.filter(course => !institutionIds.has(String(course.institution_id || ""))).length;
const coursesMissingCodeOrTitle = courses.filter(course => !String(course.course_code || "").trim() || !String(course.title || "").trim()).length;
const duplicateCourseCodes = (() => {
  const seen = new Set(); let duplicates = 0;
  for (const course of courses) {
    const code = codeNorm(course.course_code); if (!code) continue;
    const key = String(course.institution_id || "") + ":" + code;
    if (seen.has(key)) duplicates++; else seen.add(key);
  }
  return duplicates;
})();
const byInstitution = new Map(institutions.map(row => [String(row.id), []]));
for (const course of courses) {
  if (byInstitution.has(String(course.institution_id))) byInstitution.get(String(course.institution_id)).push(course);
}
const courseRows = courses.map(course => {
  let metadata = {};
  let metadataParseError = false;
  try { metadata = JSON.parse(course.metadata_json || "{}"); if (!metadata || typeof metadata !== "object" || Array.isArray(metadata)) metadataParseError = true; }
  catch { metadataParseError = true; }
  const placeholder = /title pending academic verification/i.test(String(course.title || ""));
  const sourceCandidates = [
    metadata.official_scope_source,
    ...(Array.isArray(metadata.official_source_urls) ? metadata.official_source_urls : [])
  ].filter(value => typeof value === "string");
  const source = sourceCandidates.find(value => {
    try { return new URL(value).protocol === "https:"; } catch { return false; }
  }) || "";
  let officialSourceValid = false;
  try { const parsed = new URL(source); officialSourceValid = parsed.protocol === "https:" && Boolean(parsed.hostname); } catch {}
  const level = String(metadata.official_level_code || (Array.isArray(metadata.offering_levels) ? metadata.offering_levels[0] : "") || "");
  const programmeScope = metadata.official_programme_scope || metadata.programme_scope || metadata.common_course_for_award;
  const scopeVerified = metadata.official_scope_verified === true ||
    (metadata.course_title_verified === true && metadata.department_verified === true &&
      metadata.programme_verified === true && metadata.offering_level_verified === true && sourceCandidates.length > 0);
  const programmeScopeValid = (typeof programmeScope === "string" && programmeScope.trim().length > 0) ||
    (Array.isArray(programmeScope) && programmeScope.length > 0 && programmeScope.every(x => typeof x === "string" && x.trim().length > 0));
  const fullyVerified = scopeVerified && officialSourceValid && !placeholder &&
    validLevelCode(level) && programmeScopeValid && !metadataParseError;
  return {
    institution_id: String(course.institution_id || ""),
    course_code: String(course.course_code || ""),
    title: String(course.title || ""),
    placeholder_title: placeholder,
    official_scope_verified: scopeVerified,
    official_scope_source_present: officialSourceValid,
    official_level_code: level || null,
    official_level_code_valid: validLevelCode(level),
    official_programme_scope_present: programmeScopeValid,
    metadata_parse_error: metadataParseError,
    active_unverified: String(course.status || "").toLowerCase() === "active" && !fullyVerified
  };
});
const institutionCoverage = institutions.map(institution => {
  const rows = courseRows.filter(course => course.institution_id === String(institution.id));
  const verified = rows.filter(course => course.official_scope_verified && course.official_scope_source_present &&
    !course.placeholder_title && course.official_level_code_valid && course.official_programme_scope_present &&
    !course.metadata_parse_error);
  return {
    institution_id: String(institution.id),
    institution_name: String(institution.name || ""),
    course_rows: rows.length,
    official_scope_verified_courses: verified.length,
    coverage: rows.length ? (verified.length === rows.length ? "fully_verified" : verified.length ? "partial_verified" : "unverified_course_rows") : "missing_course_catalogue"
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
  duplicate_institution_ids: duplicateInstitutionIds,
  courses_with_unknown_institution: coursesWithUnknownInstitution,
  courses_missing_code_or_title: coursesMissingCodeOrTitle,
  duplicate_course_codes_within_institution: duplicateCourseCodes,
  course_metadata_parse_errors: courseRows.filter(row => row.metadata_parse_error).length,
  course_rows_with_invalid_official_level: courseRows.filter(row => row.official_level_code && !row.official_level_code_valid).length,
  active_unverified_course_rows: courseRows.filter(row => row.active_unverified).length,
  officially_scope_verified_course_rows: courseRows.filter(row => row.official_scope_verified && row.official_scope_source_present && !row.placeholder_title && row.official_level_code_valid && row.official_programme_scope_present && !row.metadata_parse_error).length,
  placeholder_course_titles: courseRows.filter(row => row.placeholder_title).length,
  course_rows_missing_official_level_or_programme_evidence: courseRows.filter(row => !row.official_level_code_valid || !row.official_programme_scope_present).length,
  national_course_catalogue_complete: covered === institutions.length && fullyVerified === institutions.length &&
    duplicateInstitutionIds === 0 && coursesWithUnknownInstitution === 0 && coursesMissingCodeOrTitle === 0 &&
    duplicateCourseCodes === 0 && courseRows.every(row => row.official_scope_verified && row.official_scope_source_present &&
      !row.placeholder_title && row.official_level_code_valid && row.official_programme_scope_present &&
      !row.metadata_parse_error && !row.active_unverified),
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
  duplicate_institution_ids: report.duplicate_institution_ids,
  courses_with_unknown_institution: report.courses_with_unknown_institution,
  courses_missing_code_or_title: report.courses_missing_code_or_title,
  duplicate_course_codes_within_institution: report.duplicate_course_codes_within_institution,
  course_metadata_parse_errors: report.course_metadata_parse_errors,
  course_rows_with_invalid_official_level: report.course_rows_with_invalid_official_level,
  active_unverified_course_rows: report.active_unverified_course_rows,
  national_course_catalogue_complete: report.national_course_catalogue_complete
}));
