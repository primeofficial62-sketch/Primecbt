import { createClient } from "@libsql/client";
import { createRequire } from "node:module";
import { mkdir, writeFile } from "node:fs/promises";

const require = createRequire(import.meta.url);
const extractDraftTopics = require("../api/academic-topic-extraction.js");
const accountId = process.env.CLOUDFLARE_ACCOUNT_ID;
const apiToken = process.env.CLOUDFLARE_API_TOKEN;
const tursoUrl = process.env.TURSO_DATABASE_URL;
const tursoToken = process.env.TURSO_AUTH_TOKEN;
const bucketName = process.env.R2_BUCKET_NAME || "prime-cbt-pdfs";
const apply = process.env.APPLY === "true";
if (apply && (process.env.GITHUB_EVENT_NAME !== "push" ||
    process.env.GITHUB_REF_NAME !== "phase2/turso-academic-content-completion" ||
    process.env.IMPORT_DRAFTS_APPROVED !== "true")) {
  throw new Error("Draft imports require the explicitly approved staging-branch push workflow.");
}
const maxMaterials = Math.max(1, Math.min(Number(process.env.MAX_MATERIALS || 139), 139));
if (!accountId || !apiToken || !tursoUrl?.startsWith("libsql://") || !tursoToken) {
  throw new Error("Missing Cloudflare R2 read or Turso credentials.");
}
const base = "https://api.cloudflare.com/client/v4/accounts/" + accountId + "/r2/buckets/" + bucketName + "/objects";
const bucket = {
  async get(key) {
    const response = await fetch(base + "/" + encodeURIComponent(String(key)), {
      headers: { Authorization: "Bearer " + apiToken },
      signal: AbortSignal.timeout(120000)
    });
    if (response.status === 404) return null;
    if (!response.ok) throw new Error("R2 read failed (HTTP " + response.status + ").");
    const bytes = await response.arrayBuffer();
    return { arrayBuffer: async () => bytes };
  }
};
const db = createClient({ url: tursoUrl, authToken: tursoToken });
try {
  const count = await db.execute("SELECT COUNT(*) AS n FROM course_materials WHERE status='pending_review' AND course_id IS NOT NULL AND storage_key LIKE 'course-materials/%.pdf'");
  const eligible = Number(count.rows[0]?.n || 0);
  console.log("LINKED_PENDING_REVIEW_PDFS:", eligible);
  console.log("MODE:", apply ? "APPLY_DRAFTS_TO_TURSO" : "DRY_RUN_NO_WRITES");
  let offset = 0, processed = 0, batches = 0;
  const totals = { created_topics: 0, created_subtopics: 0, would_create_topics: 0, would_create_subtopics: 0, cleaned_subtopics: 0, would_clean_subtopics: 0, existing_skipped: 0, needs_ocr: 0, failed: [], preview: [], cleanup_preview: [] };
  while (processed < Math.min(maxMaterials, eligible)) {
    const limit = Math.min(3, maxMaterials - processed);
    const result = await extractDraftTopics({ bucket, tursoUrl, tursoToken, offset, limit, dryRun: !apply });
    batches++;
    processed += Number(result.processed || 0);
    offset = result.next_offset == null ? offset : Number(result.next_offset);
    for (const key of ["created_topics", "created_subtopics", "would_create_topics", "would_create_subtopics", "existing_skipped", "needs_ocr"]) {
      totals[key] += Number(result[key] || 0);
    }
    totals.failed.push(...(result.failed || []));
    totals.preview.push(...(result.preview || []));
    totals.cleanup_preview.push(...(result.cleanup_preview || []));
    console.log("TOPIC_EXTRACTION_BATCH:", JSON.stringify({ offset, ...result }));
    if (result.done || !result.processed) break;
  }
  console.log("TOPIC_EXTRACTION_TOTALS:", JSON.stringify({ batches, processed, ...totals }));
  if (totals.failed.length) console.log("TOPIC_EXTRACTION_NEEDS_REVIEW:", JSON.stringify(totals.failed));
  await mkdir("artifacts", { recursive: true });
  const report = {
    generated_at: new Date().toISOString(),
    mode: apply ? "TURSO_DRAFT_IMPORT_ONLY" : "GITHUB_DRY_RUN_NO_TURSO_WRITES",
    linked_pending_review_pdfs_scanned: processed,
    inserted_topics: totals.created_topics,
    inserted_subtopics: totals.created_subtopics,
    cleaned_subtopics: totals.cleaned_subtopics,
    would_clean_subtopics: totals.would_clean_subtopics,
    cleanup_preview: totals.cleanup_preview,
    would_create_topics: totals.would_create_topics,
    would_create_subtopics: totals.would_create_subtopics,
    existing_skipped: totals.existing_skipped,
    needs_ocr: totals.needs_ocr,
    failed: totals.failed,
    candidates: totals.preview,
    published_records: 0
  };
  const reportPath = apply ? "artifacts/topic-extraction-import-report.json" : "artifacts/topic-extraction-preview.json";
  await writeFile(reportPath, JSON.stringify(report, null, 2));
  console.log("TOPIC_EXTRACTION_REPORT_ARTIFACT:", reportPath);
  console.log(apply ? "DRAFT_ONLY_TURSO_WRITES_PERFORMED: true" : "NO_TURSO_WRITES_PERFORMED: true");
} finally {
  await db.close();
}
