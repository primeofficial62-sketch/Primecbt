import { createClient } from "@libsql/client";
import { createRequire } from "node:module";
import { createHash } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";

const require = createRequire(import.meta.url);
const pdfParse = require("pdf-parse");
const accountId = process.env.CLOUDFLARE_ACCOUNT_ID;
const apiToken = process.env.CLOUDFLARE_API_TOKEN;
const url = process.env.TURSO_DATABASE_URL;
const authToken = process.env.TURSO_AUTH_TOKEN;
const apply = process.env.APPLY === "true";
if (!accountId || !apiToken || !url?.startsWith("libsql://") || !authToken) {
  throw new Error("Missing R2/Turso read credentials.");
}
if (apply && (process.env.GITHUB_EVENT_NAME !== "push" ||
    process.env.GITHUB_REF_NAME !== "phase2/turso-academic-content-completion" ||
    process.env.IMPORT_DRAFTS_APPROVED !== "true")) {
  throw new Error("Question imports require the explicitly approved staging-branch push workflow.");
}
const db = createClient({ url, authToken });
const base = "https://api.cloudflare.com/client/v4/accounts/" + accountId + "/r2/buckets/prime-cbt-pdfs/objects";
const clean = value => String(value || "").replace(/\s+/g, " ").trim();
const hash = value => createHash("sha256").update(String(value)).digest("hex").slice(0, 24);
const norm = value => String(value || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
const packs = [
  { code: "PHY 103", expectedAnswers: 20, minimum: 10, title: "PHY 103 — General Physics I (verified-answer subset)", description: "Only items with an answer-key entry and four parsed options were imported from the supplied R2 practice PDF. This is a partial draft set, not an official past paper; academic review is required." },
  { code: "GEO 101", expectedAnswers: 20, minimum: 10, title: "GEO 101 — Geologic Features and Landforms (verified-answer subset)", description: "Only items with an answer-key entry and four parsed options were imported from the supplied R2 practice PDF. This is a partial draft set, not an official past paper; academic review is required." },
  { code: "CHM 101", expectedAnswers: 86, minimum: 50, title: "CHM 101 — General Physical Chemistry (verified-answer subset)", description: "Only items with an answer-key entry and four parsed options were imported from the supplied R2 practice PDF. Five question records failed structure validation and were excluded; all imported items require academic review before publication." }
];

function splitSource(raw) {
  const heading = /(?:^|\n)\s*(?:Section\s+[A-Z]\s*:\s*)?Answer\s+Key\b|(?:^|\n)\s*Q#\s*Ans\s*Explanation\s*\/\s*Solution\b/im.exec(raw);
  if (!heading) throw new Error("No explicit answer-key section was found.");
  return { questionText: raw.slice(0, heading.index), answerText: raw.slice(heading.index) };
}
function parseQuestions(text) {
  const questions = new Map();
  let current = null, currentOption = null;
  const append = (target, key, value) => {
    const next = clean(value);
    if (!next) return;
    target[key] = clean((target[key] ? target[key] + " " : "") + next);
  };
  const consume = fragment => {
    if (!current || !fragment.trim()) return;
    const marker = /\(([A-D])\)\s*/g;
    const markers = [...fragment.matchAll(marker)];
    if (!markers.length) {
      const single = fragment.match(/^([A-D])[.)]\s+(.+)$/i);
      if (single) {
        const key = single[1].toUpperCase();
        append(current.options, key, single[2]);
        currentOption = key;
      } else if (currentOption) append(current.options, currentOption, fragment);
      else append(current, "stem", fragment);
      return;
    }
    append(current, "stem", fragment.slice(0, markers[0].index));
    for (let i = 0; i < markers.length; i++) {
      const key = markers[i][1].toUpperCase();
      const start = markers[i].index + markers[i][0].length;
      const end = i + 1 < markers.length ? markers[i + 1].index : fragment.length;
      append(current.options, key, fragment.slice(start, end));
      currentOption = key;
    }
  };
  for (const raw of String(text || "").replace(/\r/g, "").split("\n")) {
    const line = raw.trim();
    if (!line || /^PRESIDO OF FUNAAB|^Page\s+\d+|^Section\s+[A-Z]\s*:/i.test(line)) continue;
    const match = line.match(/^(\d{1,3})[.)]\s*(.*)$/);
    if (match) {
      const number = Number(match[1]);
      if (number >= 1 && number <= 200) {
        current = { number, stem: "", options: {} };
        questions.set(number, current);
        currentOption = null;
        consume(match[2]);
        continue;
      }
    }
    consume(line);
  }
  return questions;
}
function parseAnswers(text) {
  const answers = new Map();
  for (const raw of String(text || "").replace(/\r/g, "").split("\n")) {
    const line = raw.trim();
    if (!line) continue;
    const match = line.match(/^(\d{1,3})\s*[.)]?\s*(?:Answer\s*:\s*)?([A-D])(?=\s|[-–—:]|[A-Z0-9]|$)/i);
    if (!match) continue;
    const number = Number(match[1]);
    if (number >= 1 && number <= 200) answers.set(number, match[2].toUpperCase());
  }
  return answers;
}
async function fetchPdf(key) {
  const response = await fetch(base + "/" + encodeURIComponent(key), {
    headers: { Authorization: "Bearer " + apiToken },
    signal: AbortSignal.timeout(120000)
  });
  if (!response.ok) throw new Error("R2 PDF fetch failed: HTTP " + response.status);
  return Buffer.from(await response.arrayBuffer());
}
try {
  const report = { generated_at: new Date().toISOString(), mode: apply ? "TURSO_DRAFT_IMPORT_ONLY" : "READ_ONLY_DRY_RUN", packs: [], inserted_questions: 0, inserted_options: 0, inserted_sets: 0, failed_packs: 0, published_records: 0 };
  for (const pack of packs) {
    let parsedStats = {};
    try {
    const course = await db.execute({
      sql: "SELECT id FROM courses WHERE institution_id=(SELECT id FROM institutions WHERE slug='funaab') AND course_code=?",
      args: [pack.code]
    });
    if (course.rows.length !== 1) throw new Error("Expected exactly one FUNAAB course for " + pack.code + "; found " + course.rows.length);
    const courseId = String(course.rows[0].id);
    const material = await db.execute({
      sql: "SELECT id,title,storage_key,source_etag FROM course_materials WHERE course_id=? AND status='pending_review' AND (title LIKE ? OR storage_key LIKE ?) ORDER BY title LIMIT 1",
      args: [courseId, "%" + pack.code + "%", "%" + pack.code.replace(/ /g, "_") + "%"]
    });
    if (material.rows.length !== 1) throw new Error("Expected one linked pending-review source PDF for " + pack.code + "; found " + material.rows.length);
    const source = material.rows[0];
    const pdf = await pdfParse(await fetchPdf(String(source.storage_key)));
    const raw = String(pdf.text || "").replace(/\r/g, "");
    const { questionText, answerText } = splitSource(raw);
    const questions = parseQuestions(questionText);
    const answers = parseAnswers(answerText);
    const valid = [];
    const rejected = [];
    for (const [number, answer] of answers) {
      const q = questions.get(number);
      if (!q) { rejected.push({ number, reason: "Question number missing" }); continue; }
      const keys = Object.keys(q.options).sort();
      if (keys.join("") !== "ABCD" || !q.stem || q.stem.length < 8) {
        rejected.push({ number, reason: "Question stem or four-option structure incomplete" });
        continue;
      }
      if (!q.options[answer]) { rejected.push({ number, reason: "Answer key does not match an available option" }); continue; }
      valid.push({ number, stem: q.stem, options: q.options, answer });
    }
    valid.sort((a, b) => a.number - b.number);
    parsedStats = { detected_questions: questions.size, answer_keys: answers.size, structurally_valid_items: valid.length, valid_question_numbers: valid.map(item => item.number), rejected };
    if (valid.length < pack.minimum || answers.size > pack.expectedAnswers) {
      const reason = answers.size > pack.expectedAnswers
        ? "Parsed " + answers.size + " answer entries, above the inspected baseline " + pack.expectedAnswers
        : "Only " + valid.length + " structurally valid questions; minimum is " + pack.minimum;
      report.failed_packs++;
      report.packs.push({
        course_code: pack.code, source_material_id: String(source.id), source_storage_key: String(source.storage_key),
        detected_questions: questions.size, answer_keys: answers.size, structurally_valid_items: valid.length,
        valid_question_numbers: valid.map(x => x.number), rejected, mode: "review_required", reason,
        inserted_question_rows: 0, status: "review", question_set_status: "draft", official_past_paper: false
      });
      console.log("R2_PARTIAL_QUESTION_PACK_REVIEW:", JSON.stringify(report.packs[report.packs.length - 1]));
      continue;
    }
    const sourceId = "src_r2_partial_" + norm(pack.code) + "_" + hash(source.storage_key);
    const setId = "set_r2_partial_" + norm(pack.code) + "_" + hash(source.storage_key);
    const existing = await db.execute({ sql: "SELECT id,status FROM question_sets WHERE id=?", args: [setId] });
    if (existing.rows.length && String(existing.rows[0].status) !== "draft") throw new Error("Existing set is not draft for " + pack.code + "; refusing to modify.");
    const existingQuestions = await db.execute({ sql: "SELECT COUNT(*) AS n FROM questions WHERE course_id=? AND source_id=?", args: [courseId, sourceId] });
    const existingQuestionCount = Number(existingQuestions.rows[0]?.n || 0);
    if (existingQuestionCount > valid.length) throw new Error("More questions already exist than the verified source subset for " + pack.code + "; refusing to overwrite.");
    if (apply && existingQuestionCount < valid.length) {
      await db.execute({
        sql: "INSERT OR IGNORE INTO question_sources (id,source_type,title,institution_id,publisher,source_reference,metadata_json) VALUES (?,'other',?,(SELECT id FROM institutions WHERE slug='funaab'),'PRESIDO',?,?)",
        args: [sourceId, pack.code + " R2 answer-key-verified subset", String(source.storage_key), JSON.stringify({ source_material_id: String(source.id), source_etag: String(source.source_etag || ""), classification: "partial_answer_key_verified_practice_pack", official_past_paper: false, review_required: true })]
      });
      await db.execute({
        sql: "INSERT OR IGNORE INTO question_sets (id,course_id,set_type,title,description,question_count,status,metadata_json) VALUES (?,?,'practice',?,?,?,'draft',?)",
        args: [setId, courseId, pack.title, pack.description, valid.length, JSON.stringify({ source_id: sourceId, source_material_id: String(source.id), review_required: true, official_past_paper: false, partial_answer_key_import: true })]
      });
      const statements = [];
      for (let i = 0; i < valid.length; i++) {
        const item = valid[i];
        const questionId = "q_r2_partial_" + norm(pack.code) + "_" + String(item.number).padStart(3, "0") + "_" + hash(source.storage_key);
        statements.push({
          sql: "INSERT OR IGNORE INTO questions (id,course_id,source_id,question_type,question_text,correct_answer,explanation,status,metadata_json) VALUES (?,?,?,'multiple_choice',?,?,NULL,'review',?)",
          args: [questionId, courseId, sourceId, item.stem, item.answer, JSON.stringify({ source_material_id: String(source.id), source_storage_key: String(source.storage_key), source_question_number: item.number, answer_key_verified: true, explanation_in_source: pack.code === "CHM 101", review_required: true })]
        });
        for (const key of ["A", "B", "C", "D"]) {
          statements.push({
            sql: "INSERT OR IGNORE INTO question_options (id,question_id,option_key,option_text,sort_order) VALUES (?,?,?,?,?)",
            args: ["qo_" + questionId + "_" + key, questionId, key, item.options[key], ["A", "B", "C", "D"].indexOf(key)]
          });
        }
        statements.push({ sql: "INSERT OR IGNORE INTO question_set_items (question_set_id,question_id,sort_order,marks) VALUES (?,?,?,1)", args: [setId, questionId, i] });
      }
      for (let i = 0; i < statements.length; i += 80) await db.batch(statements.slice(i, i + 80), "write");
      await db.execute({
        sql: "INSERT OR IGNORE INTO content_import_batches (id,source_system,source_reference,status,records_seen,records_imported,records_skipped,started_at,completed_at,metadata_json) VALUES (?, 'cloudflare_r2', ?, 'completed', ?, ?, 0, ?, ?, ?)",
        args: ["r2_partial_" + norm(pack.code) + "_" + hash(source.storage_key), String(source.storage_key), valid.length, valid.length, new Date().toISOString(), new Date().toISOString(), JSON.stringify({ course_code: pack.code, questions: valid.length, question_set_id: setId, source_id: sourceId, question_status: "review", set_status: "draft" })]
      });
    }
    const after = apply ? await db.execute({ sql: "SELECT COUNT(*) AS n FROM questions WHERE course_id=? AND source_id=?", args: [courseId, sourceId] }) : null;
    const inserted = apply ? Number(after.rows[0]?.n || 0) : 0;
    report.packs.push({
      course_code: pack.code, source_material_id: String(source.id), source_storage_key: String(source.storage_key),
      detected_questions: questions.size, answer_keys: answers.size, structurally_valid_items: valid.length,
      valid_question_numbers: valid.map(x => x.number), rejected, mode: apply ? "draft_import" : "dry_run",
      existing_question_rows: existingQuestionCount, verified_question_rows_after_import: inserted,
      status: "review", question_set_status: "draft", official_past_paper: false
    });
    report.inserted_questions += inserted;
    if (apply && inserted > 0) report.inserted_sets++;
    console.log("R2_PARTIAL_QUESTION_PACK:", JSON.stringify(report.packs[report.packs.length - 1]));
    } catch (error) {
      const failure = {
        course_code: pack.code,
        mode: apply ? "draft_import" : "dry_run",
        status: "review",
        reason: String(error?.message || error).slice(0, 500),
        ...parsedStats,
        inserted_question_rows: 0,
        question_set_status: "draft",
        official_past_paper: false
      };
      report.packs.push(failure);
      console.log("R2_PARTIAL_QUESTION_PACK_REVIEW:", JSON.stringify(failure));
    }
  }
  report.failed_packs = report.packs.filter(item => item.reason).length;
  await mkdir("artifacts", { recursive: true });
  const path = apply ? "artifacts/r2-partial-question-import-report.json" : "artifacts/r2-partial-question-import-preview.json";
  await writeFile(path, JSON.stringify(report, null, 2));
  console.log("R2_PARTIAL_QUESTION_REPORT:", path);
  console.log("R2_PARTIAL_QUESTION_IMPORT_COMPLETE:", apply);
  console.log("PUBLISHED_QUESTIONS:", 0);
} finally {
  await db.close();
}
