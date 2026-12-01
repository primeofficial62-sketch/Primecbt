# PRIME CBT Question Engine 2.0 — Implementation Work Plan

Status: first implementation is on the isolated feature branch; not deployed or merged.
Provider: Gemini through the existing Admin > API Keys configuration. The key manager itself is unchanged.
Target: 500 questions per course, counting existing questions toward the course total.
Pilot: maximum 10 registered courses.
Batch size: 25 candidates.
Review: two separate Gemini review calls plus deterministic validation.
Initial source scope: uploaded PDF materials only. Academic-reference and supplemental-knowledge ingestion are not enabled in this first pilot build.

## Safety boundary
- Work only on `feat/prime-cbt-question-engine-v2`.
- Do not deploy, merge to main, execute SQL on production, change API keys, restart/reset the live legacy queue, or delete/modify existing question rows.
- Existing legacy jobs are left untouched and are excluded from the new v2 dispatcher.
- The migration remains a draft. It has been tested against a disposable PostgreSQL 16 database in GitHub Actions, not against production and not against a paid Supabase branch.
- Do not start the ten-course pilot until a non-production PRIME CBT dataset with representative PDFs and Gemini credentials has been verified.

## Verified audit findings
- Repository: `primeofficial62-sketch/Primecbt`.
- Runtime: Cloudflare Worker `primecbt`, entry `src/index.mjs`.
- Main generation orchestration and Gemini key manager: `api/admin.js`.
- Gemini keys remain managed in the existing Admin > API Keys section.
- Existing PDF and generic course-description generation paths were separate. New v2 queue actions use PDF-grounded generation; the old generic course-description action is disabled.
- `materials.course` is TEXT; there is no `materials.course_id`.
- `questions.source_material_id` is TEXT while `materials.id` is UUID.
- Existing `questions.difficulty` accepts only `easy`, `medium`, `hard`.
- Existing `question_jobs.job_kind` accepts only `course` and `pdf`; existing job statuses are `pending`, `running`, `done`, `failed`, `cancelled`.
- Existing `question_quality_reviews` and `question_topics` are not changed by the v2 migration.
- Historical question/job/key counts in earlier audit snapshots are not treated as current live counts.

## Implemented on the feature branch
1. Page-aware PDF extraction using the existing PDF parser; scanned pages are OCR'd one page at a time when the PDF library is available.
2. Course blueprint generation from extracted PDF pages.
3. Gemini candidate generation in batches of up to 25, with page numbers and verbatim source excerpts required.
4. Two distinct reviewer prompts/calls. Reviewer 1 checks subject accuracy, answer key and evidence; reviewer 2 independently checks assessment quality, ambiguity, distractors and traceability.
5. Deterministic validation for question length, exactly four distinct options, answer index, explanation, allowed difficulty, source fields, page numbers, exact source-quote presence and normalized duplicates.
6. Durable v2 batch records, candidate records, review records, idempotency keys and resumable question jobs.
7. Backward-compatible question metadata columns. The legacy difficulty field is mapped to `medium` or `hard`; the detailed v2 difficulty is stored separately.
8. A database-backed ten-course pilot scope and a matching admin UI limit.
9. Existing Gemini key management is reused. No API key values are copied into the codebase.
10. Legacy question rows are not deleted or rewritten. Existing legacy queue records are not dispatched by the v2 worker.

## Not yet verified / still required
- A real health probe of the configured Gemini keys and model availability.
- A live Gemini generation/review run using representative PRIME CBT PDFs in an isolated, non-production dataset.
- End-to-end verification of PDF text extraction and scanned-page OCR against the actual course materials.
- Academic-reference retrieval, supplemental-knowledge review and human approval workflow.
- A deterministic numerical/calculation verifier beyond the AI review stages.
- Semantic near-duplicate detection beyond normalized exact matching and reviewer scrutiny.
- Detailed admin telemetry for stage-by-stage totals and manual review of at least 30 questions per pilot course.
- Full resume/retry and duplicate-insert tests under injected failures.

## Difficulty and cognitive targets
Difficulty target: 10% moderate, 55% difficult, 25% very difficult, 10% advanced.
Cognitive target: 10% foundational, 25% interpretation/comparison, 35% application/problem-solving, 20% analysis/multistep, 10% synthesis/evaluation.
These are generation targets in the prompts, not yet enforced as exact database-wide quotas.
The legacy difficulty field remains compatible; v2 detail is stored in `difficulty_v2`. No legacy row is rewritten.

## Database plan
Add isolated tables: `qgen_pilot_courses`, `qgen_course_blueprints`, `qgen_batches`, `qgen_candidates`, `qgen_reviews`, `qgen_sources`, `qgen_events`.
Add backward-compatible provenance columns to `questions` and v2 stage/heartbeat/checkpoint columns to `question_jobs`.
Enable RLS on every new public table. Revoke anon/authenticated access and grant only service_role; application access remains server-side.
Keep `question_quality_reviews`, `question_topics`, all existing questions and student history unchanged.
Migration file: `docs/sql/prime-cbt-engine-v2-draft.sql`.
Schema test: `tests/engine-v2-schema-fixture.sql`, applied by GitHub Actions to an ephemeral PostgreSQL 16 service. This is free CI testing and does not modify any Supabase project.

## Pilot
Ten courses only. The admin UI queues at most the first 10 selected courses; the server also records and enforces a ten-course cap.
The intended mix is three calculation-heavy, three theory-heavy, two practical/field-based and two mixed courses.
Inspect at least 30 questions per course. Acceptance includes page provenance, topic coverage, answer correctness, explanations, difficulty/cognitive mix, duplicate protection, both reviewer decisions, safe resume and saved-row reconciliation.
No rollout to the remaining courses until pilot results are reviewed and explicitly approved.

## Rollback
Stop dispatching v2 jobs and revert the Worker code to the previous tested commit if necessary. Existing legacy rows and student history remain untouched. Prefer leaving additive qgen tables unused rather than performing destructive rollback. Never delete question rows or student history as rollback.

## Implementation progress
- A. Validation contracts and unit tests: implemented.
- B. Schema audit, corrected migration draft and isolated PostgreSQL migration test: implemented; CI passing.
- C. Gemini integration and page-aware PDF extraction: implemented in code; real credentials/materials not yet tested.
- D. Blueprint, 25-item generation, two AI reviews and deterministic gate: first implementation complete; mocked runtime test added.
- E. Durable v2 dispatch, job status and ten-course guard: implemented on feature branch.
- F. Real ten-course pilot and manual quality inspection: not started.

## Release gate
This branch is a development candidate, not a production release. Do not merge, deploy, apply the migration to the live database, or start production generation until the real Gemini/PDF pilot has passed review.
