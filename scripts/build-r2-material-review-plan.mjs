import { readFile, mkdir, writeFile } from "node:fs/promises";

const evidencePath = process.env.R2_EVIDENCE_PATH || "artifacts/r2-course-code-evidence.json";
const backupPath = process.env.ACADEMIC_BACKUP_PATH || "backups/academic-catalogue/prime-cbt-academic-content.json";
const outputPath = process.env.R2_REVIEW_PLAN_PATH || "artifacts/r2-material-review-plan.json";
const evidence = JSON.parse(await readFile(evidencePath, "utf8"));
const backup = JSON.parse(await readFile(backupPath, "utf8"));
if (!Array.isArray(evidence.documents) || !Array.isArray(backup.tables?.courses)) {
  throw new Error("R2 evidence or academic backup has an invalid structure.");
}
const norm = value => String(value || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
const coursesByCode = new Map();
for (const row of backup.tables.courses) {
  let metadata = {};
  try { metadata = JSON.parse(row.metadata_json || "{}"); } catch {}
  const aliases = Array.isArray(metadata.aliases) ? metadata.aliases : [];
  for (const value of [row.course_code, ...aliases]) {
    const key = norm(value);
    if (!key) continue;
    const list = coursesByCode.get(key) || [];
    if (!list.some(item => item.id === row.id)) list.push({
      id: String(row.id), course_code: String(row.course_code), title: String(row.title || ""),
      institution_id: String(row.institution_id || "")
    });
    coursesByCode.set(key, list);
  }
}
const documents = evidence.documents.map(doc => {
  if (doc.parse_error) return {
    r2_key: String(doc.r2_key || ""), filename: String(doc.filename || ""),
    decision: "manual_pdf_review", reason: "PDF could not be parsed by the read-only evidence job.",
    candidate_courses: [], evidence: []
  };
  const candidates = Array.isArray(doc.candidates) ? doc.candidates : [];
  const strong = candidates.filter(candidate => {
    const context = (candidate.evidence || []).join(" ");
    return Boolean(candidate.filename_match) ||
      Number(candidate.body_occurrences || 0) >= 2 ||
      /COURSE\s*(CODE|OUTLINE)|CODE\s*:/i.test(context);
  });
  const matches = new Map();
  const unresolved = [];
  for (const candidate of strong) {
    const key = norm(candidate.code);
    const rows = coursesByCode.get(key) || [];
    if (!rows.length) unresolved.push(String(candidate.code || ""));
    for (const row of rows) matches.set(row.id, row);
  }
  const candidateCourses = [...matches.values()];
  let decision = "manual_review";
  let reason = "No unique, strong course-code match; do not assign automatically.";
  if (candidateCourses.length === 1 && unresolved.length === 0 && strong.length > 0) {
    decision = "single_course_candidate";
    reason = "One catalogue course matches the strong PDF evidence; human approval is still required.";
  } else if (candidateCourses.length > 1) {
    decision = "multi_course_document";
    reason = "The PDF contains strong evidence for multiple catalogue courses.";
  } else if (unresolved.length) {
    decision = "course_missing_from_catalogue";
    reason = "Strong PDF course-code evidence has no matching course row in the repository snapshot.";
  } else if (!strong.length) {
    decision = "insufficient_course_code_evidence";
  }
  return {
    r2_key: String(doc.r2_key || ""), filename: String(doc.filename || ""),
    etag: doc.etag || null, size_bytes: Number(doc.size_bytes || 0),
    parsed_pages: Number(doc.parsed_pages || 0), ocr_used: Boolean(doc.ocr_used),
    decision, reason, candidate_courses: candidateCourses,
    unresolved_codes: unresolved,
    evidence: strong.map(item => ({
      code: String(item.code || ""), filename_match: Boolean(item.filename_match),
      body_occurrences: Number(item.body_occurrences || 0),
      excerpts: Array.isArray(item.evidence) ? item.evidence.slice(0, 4) : []
    })),
    text_preview: String(doc.text_preview || "").slice(0, 1600)
  };
});
const summary = {
  generated_at: new Date().toISOString(),
  mode: "GITHUB_ARTIFACT_ONLY_NO_DATABASE_WRITES",
  evidence_source: evidencePath,
  catalogue_snapshot: backupPath,
  evidence_document_count: evidence.documents.length,
  single_course_candidates: documents.filter(x => x.decision === "single_course_candidate").length,
  multi_course_documents: documents.filter(x => x.decision === "multi_course_document").length,
  missing_catalogue_courses: documents.filter(x => x.decision === "course_missing_from_catalogue").length,
  insufficient_evidence: documents.filter(x => x.decision === "insufficient_course_code_evidence").length,
  manual_pdf_review: documents.filter(x => x.decision === "manual_pdf_review").length,
  other_manual_review: documents.filter(x => x.decision === "manual_review").length,
  auto_assignments: 0,
  database_writes: 0,
  documents
};
await mkdir("artifacts", { recursive: true });
await writeFile(outputPath, JSON.stringify(summary, null, 2));
console.log("R2_MATERIAL_REVIEW_PLAN:", outputPath);
console.log("R2_MATERIAL_REVIEW_SUMMARY:", JSON.stringify({
  evidence_document_count: summary.evidence_document_count,
  single_course_candidates: summary.single_course_candidates,
  multi_course_documents: summary.multi_course_documents,
  missing_catalogue_courses: summary.missing_catalogue_courses,
  insufficient_evidence: summary.insufficient_evidence,
  manual_pdf_review: summary.manual_pdf_review,
  other_manual_review: summary.other_manual_review,
  auto_assignments: 0,
  database_writes: 0
}));
