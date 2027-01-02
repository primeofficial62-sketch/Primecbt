# PRIME CBT Phase 2 — Turso Academic Content Completion

## Execution boundary
- Work is staged in GitHub only until the all-phase release window.
- Do not merge or deploy this phase before the user's explicit release approval and Cloudflare D1 quota reset.
- Do not query or mutate Cloudflare D1 during Phase 2 validation.
- Turso owns academic catalogue, offerings, topics/subtopics, question sources, questions/options/answers/explanations, question sets and past-question metadata.
- R2 remains the sole byte store for PDFs and course materials. Do not copy, move, rename or delete R2 objects.
- New Supabase remains Auth/Identity and Paystack only. Never access the retired Supabase project.
- External Exams are out of scope.

## Live baseline observed on 2 January 2027

A read-only GitHub Actions audit completed at 12:44 UTC and observed:
- 377 institutions and 58 FUNAAB programmes.
- 174 FUNAAB course records: 1 active and 173 inactive pending review.
- 39 evidence-backed FUNAAB programme/level offerings.
- 139 R2 course-material metadata rows: 109 linked, 29 marked duplicate, 30 unlinked.
- 330 questions, 1,320 options, 300 questions in review and 30 published.
- Four question sets: one published and three draft.
- **0 course topics and 0 subtopics**; the active ANP 101 course has published questions but no published topic mapping.
- The R2 registry reconciliation found 148 total R2 objects (139 course-material PDFs), 139 matching D1/Turso registry rows, valid duplicate links and no missing R2 objects. It also reported 0 student-catalog-eligible material rows.

The audit was read-only. It did not modify D1, Turso or R2. These observed values are a dated snapshot and must be refreshed before release.

## Phase 2 acceptance checks
1. Verify schema, table presence, row totals and foreign-key relationships in Turso.
2. Verify every topic belongs to a valid course; every subtopic belongs to a topic; every question's optional topic/subtopic/source references are valid and course-consistent.
3. Verify every multiple-choice question has exactly four options and a correct-answer key matching one of those options.
4. Verify published questions meet the same answer/option requirements.
5. Verify each question set's declared count equals its actual items; published sets contain only published questions.
6. Extract topic/subtopic candidates from linked R2 PDFs into draft-only Turso records; manually review and publish only verified syllabus headings. The phase remains blocked while the active course has no published topic coverage.
7. Keep all evidence-incomplete courses inactive and all unreviewed question packs in draft/review.
8. Reconcile official institution, faculty, department, programme, course, level and semester evidence before creating additional course offerings.
9. Expand course/topic/question coverage beyond FUNAAB only from verified source material; never fabricate catalogue rows or infer levels from course-code prefixes.
10. Confirm student-facing Practice/Mock/Materials/question-generation handlers use only reconciled content and preserve the current launch safety gate.
11. Run the focused academic tests and the read-only Turso verification workflow; attach results to the Phase 2 PR.

## Known content gaps
- A full verified course catalogue for all 377 Nigerian institutions is not yet evidenced by the current repository audit.
- Complete course topic/subtopic coverage is not yet established.
- The current question bank is only a small subset of the target national content inventory.
- Unlinked R2 material metadata must be reviewed and mapped from evidence; R2 bytes are not a migration task.
- Production acceptance must confirm student-facing reads and Admin academic-content workflows without opening unverified content.

## Safety
The Phase 2 Turso verifier uses read-only queries. Topic extraction reads existing PDF objects from R2 and writes only draft topic/subtopic rows to Turso when explicitly run with apply enabled. It never changes R2 objects or D1 records. The existing all-PR R2 registry reconciliation workflow was found to run D1 read-only checks automatically; its trigger is being narrowed so future Phase 2 PR checks do not consume D1 quota. No D1 production migrations, D1 queries, Cloudflare deployments, payment operations, Auth changes or R2 object mutations are part of this phase.
