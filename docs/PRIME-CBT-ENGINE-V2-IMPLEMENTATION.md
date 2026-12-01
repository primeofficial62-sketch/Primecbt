# PRIME CBT Question Engine 2.0 — Implementation Work Plan

Status: approved for development-branch implementation; production remains unchanged.
Provider: Gemini using existing configured credentials.
Target: 500 valid questions per course, counting structurally valid existing questions.
Pilot: 10 courses.
Batch size: 25 candidates.
Review: two distinct Gemini review stages plus deterministic checks.
Sources: uploaded course materials first; trusted academic sources and clearly labelled Gemini supplemental knowledge when needed.

## Safety boundary
- Work only on `feat/prime-cbt-question-engine-v2`.
- Do not deploy, merge to main, execute SQL on production, change API keys, restart/reset the live queue, or delete/modify existing question rows.
- Do not run pilot generation against production until migrations and code are reviewed and a non-production database test has passed.

## Audit findings
- Existing repository: `primeofficial62-sketch/Primecbt`.
- Runtime: Cloudflare Worker `primecbt`, entry `src/index.mjs`.
- Main generation orchestration: `api/admin.js`.
- Gemini key loading and calls already exist in `api/admin.js`; current key table has 20 enabled Gemini rows, 2 outside recorded cooldown, 18 with recorded errors.
- Current PDF queue snapshot: 117 jobs (111 pending, 4 running, 2 failed); saved counters are zero in that snapshot.
- Existing bank: 31,702 rows in `public.questions`.
- Existing difficulty constraint: easy, medium, hard.
- Existing source fields: `source_material_id` (text), `source_quote`; page-level provenance is not represented in `questions`.
- Existing review backlog is in `question_quality_reviews`; it must remain untouched.
- Current PDF generation and generic course-description generation are separate paths. Engine 2.0 must use one explicit, source-aware pipeline and must never silently fall back to generic generation when PDF extraction fails.

## Design
1. Gemini provider manager: health probe, configured model capability checks, quota/error classification, bounded retries, no key values in logs.
2. PDF intelligence: extract text/OCR, preserve page numbers, deduplicate chunks, detect scanned/empty/corrupt files.
3. Course blueprint: topic/subtopic map, learning outcomes, question allocation, difficulty and cognitive distributions.
4. Generator: 25 candidates per batch, four options, one best answer, detailed worked explanation, provenance classification.
5. Review A: independently solve and check subject correctness, source support, calculations, units and answer key.
6. Review B: independently assess item-writing quality, ambiguity, distractors, difficulty, coverage and near-duplicates.
7. Deterministic gate: schema validation, exactly four options, valid correct index, non-empty explanation, page/source checks, normalized exact duplicate checks, semantic duplicate review, calculation verifier where deterministic formula support exists.
8. Persistence: insert only accepted questions; record batch and review audit; use idempotency keys so retry cannot double-insert.
9. Durable queue: leases, heartbeat, checkpoints, retry/backoff, stale-worker recovery and one course job per active lease.
10. Dashboard: show generated, reviewed, approved, rejected and saved counts separately; saved count must be queried/confirmed from inserted rows.

## Difficulty and cognitive targets
Difficulty: 10% moderate, 55% difficult, 25% very difficult, 10% advanced.
Legacy database compatibility: keep easy/medium/hard values readable; add very_hard and advanced. Do not rewrite legacy rows.
Cognitive mix: 10% foundational, 25% interpretation/comparison, 35% application/problem-solving, 20% analysis/multistep, 10% synthesis/evaluation. Balance with difficulty by course; do not mechanically force every course into identical question types.

## Source classifications
- PDF_GROUNDED: supported by uploaded course material, with material ID, page numbers and short excerpt.
- ACADEMIC_REFERENCE: supported by a verified academic reference; store bibliographic details and URL where available.
- SUPPLEMENTAL_KNOWLEDGE: based on Gemini general subject knowledge, explicitly labelled; must receive human academic approval before inclusion in student-facing exam sets.
Never invent source titles, page numbers, quotations or URLs. Flag contradictions between lecture materials and supplemental references.

## Database plan
Add isolated qgen tables: qgen_course_blueprints, qgen_batches, qgen_reviews, qgen_sources, qgen_events.
Add backward-compatible provenance columns to questions and stage/heartbeat/checkpoint columns to question_jobs.
Enable RLS on every new public table. Revoke anon/authenticated access and grant only service_role; application access remains server-side.
Keep question_quality_reviews and existing student history unchanged.
Migration SQL is staged separately for review and must be applied to a development database first.

## Pilot
Ten courses: three calculation-heavy, three theory-heavy, two practical/field-based, two mixed.
Inspect at least 30 questions per course. Acceptance includes extraction/page provenance, topic coverage, difficulty balance, answer correctness, explanation quality, calculation verification, duplicate protection, reviewer decisions, safe resume, and database/job counter reconciliation.
No automatic rollout to all queued courses until pilot review is explicitly approved.

## Rollback
Disable the Engine 2.0 feature flag and stop dispatching new v2 work. Keep legacy records untouched. Preserve qgen audit rows. Revert Worker code to the previous tested commit if necessary. Prefer leaving additive qgen tables and expanded constraints unused rather than destructive rollback. Never delete question rows or student history as rollback.

## Implementation order
A. Build pure validation contracts and tests.
B. Add migration draft and test against a Supabase development branch.
C. Implement provider health and PDF extraction modules.
D. Implement blueprint, batch generator, two reviewers and deterministic gate.
E. Implement durable dispatch, checkpoints and admin telemetry.
F. Run ten-course pilot in non-production, inspect outputs, then request approval for production rollout.
