import { readFile, mkdir, writeFile } from "node:fs/promises";
import { createClient } from "@libsql/client";

const evidencePath = process.env.R2_EVIDENCE_PATH || "artifacts/r2-course-code-evidence.json";
const outputPath = process.env.R2_REVIEW_PLAN_PATH || "artifacts/r2-material-review-plan.json";
const url = process.env.TURSO_DATABASE_URL;
const authToken = process.env.TURSO_AUTH_TOKEN;
if (!url?.startsWith("libsql://") || !authToken) throw new Error("Missing read-only Turso credentials.");

const evidence = JSON.parse(await readFile(evidencePath, "utf8"));
if (!Array.isArray(evidence.documents)) throw new Error("R2 evidence report has an invalid structure.");
const db = createClient({ url, authToken });
const norm = value => String(value || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
try {
  const [unlinkedResult, courseResult] = await Promise.all([
    db.execute("SELECT id,course_id,title,storage_key,source_etag,course_code_candidates_json,status FROM course_materials WHERE status='pending_review' AND course_id IS NULL ORDER BY storage_key"),
    db.execute("SELECT id,institution_id,course_code,title,metadata_json FROM courses ORDER BY institution_id,course_code")
  ]);
  const coursesByCode = new Map();
  for (const row of courseResult.rows) {
    let metadata = {};
    try { metadata = JSON.parse(String(row.metadata_json || "{}")); } catch {}
    const aliases = Array.isArray(metadata.aliases) ? metadata.aliases : [];
    for (const value of [row.course_code, ...aliases]) {
      const key = norm(value);
      if (!key) continue;
      const list = coursesByCode.get(key) || [];
      if (!list.some(item => String(item.id) === String(row.id))) list.push({
        id: String(row.id), institution_id: String(row.institution_id || ""),
        course_code: String(row.course_code), title: String(row.title || "")
      });
      coursesByCode.set(key, list);
    }
  }
  const evidenceByKey = new Map(evidence.documents.map(doc => [String(doc.r2_key || ""), doc]));
  const documents = unlinkedResult.rows.map(row => {
    const key = String(row.storage_key || "");
    const doc = evidenceByKey.get(key);
    if (!doc || doc.parse_error) return {
      material_id: String(row.id), r2_key: key, filename: String(row.title || key.split("/").pop()),
      decision: "manual_pdf_review", reason: !doc ? "No matching fresh R2 evidence document." : "PDF parsing failed.",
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
      const rows = coursesByCode.get(norm(candidate.code)) || [];
      if (!rows.length) unresolved.push(String(candidate.code || ""));
      for (const course of rows) matches.set(course.id, course);
    }
    const candidateCourses = [...matches.values()];
    let decision = "manual_review";
    let reason = "No unique, strong course-code match; keep the material unassigned.";
    if (candidateCourses.length === 1 && unresolved.length === 0 && strong.length > 0) {
      decision = "single_course_candidate";
      reason = "One catalogue course matches the strong PDF evidence; human approval is still required.";
    } else if (candidateCourses.length > 1) {
      decision = "multi_course_document";
      reason = "The PDF contains strong evidence for multiple catalogue courses.";
    } else if (unresolved.length) {
      decision = "course_missing_from_catalogue";
      reason = "Strong PDF course-code evidence has no matching course row in the live Turso catalogue.";
    } else if (!strong.length) {
      decision = "insufficient_course_code_evidence";
    }
    return {
      material_id: String(row.id), r2_key: key, filename: String(doc.filename || row.title || ""),
      source_etag: String(row.source_etag || ""), status: String(row.status || ""),
      decision, reason, candidate_courses: candidateCourses, unresolved_codes: unresolved,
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
    mode: "LIVE_TURSO_READ_ONLY_GITHUB_ARTIFACT_NO_WRITES",
    unlinked_pending_review_rows: unlinkedResult.rows.length,
    fresh_r2_evidence_documents: evidence.documents.length,
    single_course_candidates: documents.filter(x => x.decision === "single_course_candidate").length,
    multi_course_documents: documents.filter(x => x.decision === "multi_course_document").length,
    missing_catalogue_courses: documents.filter(x => x.decision === "course_missing_from_catalogue").length,
    insufficient_evidence: documents.filter(x => x.decision === "insufficient_course_code_evidence").length,
    manual_pdf_review: documents.filter(x => x.decision === "manual_pdf_review").length,
    other_manual_review: documents.filter(x => x.decision === "manual_review").length,
    auto_assignments: 0, database_writes: 0, documents
  };
  await mkdir("artifacts", { recursive: true });
  await writeFile(outputPath, JSON.stringify(summary, null, 2));
  console.log("R2_MATERIAL_REVIEW_PLAN:", outputPath);
  console.log("MANUAL_REVIEW_DETAIL:", JSON.stringify(documents
    .filter(item => item.decision !== "single_course_candidate")
    .map(item => ({
      material_id: item.material_id, r2_key: item.r2_key, filename: item.filename,
      decision: item.decision, reason: item.reason, unresolved_codes: item.unresolved_codes || [],
      evidence: item.evidence || [], text_preview: item.text_preview || ""
    }))));
  console.log("R2_MATERIAL_REVIEW_SUMMARY:", JSON.stringify({
    unlinked_pending_review_rows: summary.unlinked_pending_review_rows,
    fresh_r2_evidence_documents: summary.fresh_r2_evidence_documents,
    single_course_candidates: summary.single_course_candidates,
    multi_course_documents: summary.multi_course_documents,
    missing_catalogue_courses: summary.missing_catalogue_courses,
    insufficient_evidence: summary.insufficient_evidence,
    manual_pdf_review: summary.manual_pdf_review,
    other_manual_review: summary.other_manual_review,
    auto_assignments: 0, database_writes: 0
  }));
} finally {
  await db.close();
}
