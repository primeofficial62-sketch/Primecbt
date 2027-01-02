# PRIME CBT Phase 2 — Turso Academic Content Completion

## Execution boundary
- Work is staged in GitHub only until the all-phase release window.
- Do not merge or deploy this phase before the user's explicit release approval and Cloudflare D1 quota reset.
- Do not query or mutate Cloudflare D1 during Phase 2 validation.
- Turso owns academic catalogue, offerings, topics/subtopics, question sources, questions/options/answers/explanations, question sets and past-question metadata.
- R2 remains the sole byte store for PDFs and course materials. Do not copy, move, rename or delete R2 objects.
- New Supabase remains Auth/Identity and Paystack only. Never access the retired Supabase project.
- External Exams are out of scope.

## Baseline recorded in repository
The current verification contract in `scripts/verify-turso-content-imports.mjs` expects:
- 377 institutions, with the directory/faculty/department/programme/level reference copy already represented in Turso.
- FUNAAB: 40 course rows, 1 active and 39 inactive pending review; 39 evidence-backed course offerings.
- R2 material registry: 139 metadata rows, 83 linked and 29 marked duplicate; original files remain in R2.
- Question bank: 330 questions, 1,320 options, 300 questions in review and 30 published.
- Four question sets: one published, three draft.

These are verification targets from the committed audit contract, not a fresh live database observation. The read-only workflow must pass before this baseline can be called current.

## Phase 2 acceptance checks
1. Verify schema, table presence, row totals and foreign-key relationships in Turso.
2. Verify every topic belongs to a valid course; every subtopic belongs to a topic; every question's optional topic/subtopic/source references are valid and course-consistent.
3. Verify every multiple-choice question has exactly four options and a correct-answer key matching one of those options.
4. Verify published questions meet the same answer/option requirements.
5. Verify each question set's declared count equals its actual items; published sets contain only published questions.
6. Keep all evidence-incomplete courses inactive and all unreviewed question packs in draft/review.
7. Reconcile official institution, faculty, department, programme, course, level and semester evidence before creating additional course offerings.
8. Expand course/topic/question coverage beyond FUNAAB only from verified source material; never fabricate catalogue rows or infer levels from course-code prefixes.
9. Confirm student-facing Practice/Mock/Materials/question-generation handlers use only reconciled content and preserve the current launch safety gate.
10. Run the focused academic tests and the read-only Turso verification workflow; attach results to the Phase 2 PR.

## Known content gaps
- A full verified course catalogue for all 377 Nigerian institutions is not yet evidenced by the current repository audit.
- Complete course topic/subtopic coverage is not yet established.
- The current question bank is only a small subset of the target national content inventory.
- Unlinked R2 material metadata must be reviewed and mapped from evidence; R2 bytes are not a migration task.
- Production acceptance must confirm student-facing reads and Admin academic-content workflows without opening unverified content.

## Safety
All validation queries in this phase are SELECT/count/integrity checks. Import scripts that write to Turso or read R2 must be separately reviewed and explicitly run only against their named content batches. No D1 production migrations, D1 queries, Cloudflare deployments, payment operations, Auth changes or R2 object mutations are part of this phase.
