# PRIME CBT Phase 2 — Turso Academic Content Completion

## Execution boundary
- All changes in this phase are staged and tested in GitHub only.
- Keep PR #766 open and unmerged. Do not deploy or merge until the user explicitly authorizes a later release.
- Do not query or mutate Cloudflare D1 during this phase.
- The explicitly approved R2 topic import writes only evidence-backed draft topics/subtopics to Turso; all other validation queries remain read-only.
- Turso owns academic catalogue, offerings, topics/subtopics, question sources, questions/options/answers/explanations, question sets and past-question metadata.
- R2 remains the sole byte store for PDFs and course materials. Do not copy, move, rename or delete R2 objects.
- Supabase is Auth/Identity only. D1 owns application profiles, payments, subscriptions and entitlements. Never access the retired Supabase project.
- External Exams are out of scope.

## Latest verified live baseline — 2 January 2027

The read-only Turso audit on the current PR head reported:
- 377 institutions and 58 FUNAAB programmes.
- 174 FUNAAB course rows: 1 active and 173 inactive pending review.
- 39 evidence-backed FUNAAB programme/level offerings.
- 139 R2 course-material metadata rows: 109 linked, 29 duplicates, and 1 unlinked pending-review record. The 29 duplicate rows are not actionable unlinked materials.
- 450 questions and 1,800 options after the approved partial R2 import; 420 questions in review and 30 published.
- Seven question sets: one published and six draft.
- Question/source/option/set integrity checks passed: zero orphan questions, zero invalid multiple-choice answer/option sets, zero question-set count mismatches, and zero published sets containing unpublished questions.
- The pre-import snapshot had 0 topics and 0 subtopics; the controlled R2 import has since inserted 43 topics and 39 subtopics as drafts.

A controlled R2 extraction scanned 109 linked, pending-review PDFs and identified 45 topic candidates and 44 subtopic candidates. The explicitly approved draft-only import inserted **43 topics and 39 subtopics** into Turso. Nine duplicate/existing records were skipped. All inserted records remain drafts and none were published. Twelve PDFs need OCR/manual review and 85 PDFs did not yield reliably numbered headings.

The earlier R2 registry audit found 148 total R2 objects (139 course-material PDFs), 139 matching D1/Turso registry rows, valid duplicate links and no missing R2 object references. This does not mean all 139 PDFs are correctly mapped to a course: the latest live review found 1 pending-review metadata row with no course link; 29 other rows are classified as duplicates.

## R2 course-material reconciliation

- R2 PDF bytes remain in `prime-cbt-pdfs`; only metadata and course links are considered.
- The read-only evidence workflow extracts full-document course-code evidence and OCRs scanned PDFs where possible.
- A GitHub Actions planner compares fresh R2 evidence with live read-only Turso material/course rows and emits a review artifact. The targeted re-review confirmed the single unlinked pending-review PDF has no reliable course-code evidence, even after OCR. It is retained as an explicit manual-review exception; no guessed course link is written.
- A single-course candidate is not automatically assigned; every proposed link remains subject to human review.
- Ambiguous, multi-course, missing-catalogue and OCR/manual-review files remain unassigned.
- The legacy D1/Turso mapping workflow is now manual-dispatch only, defaults to no writes, and requires both an explicit input and a repository owner gate before it can write. Do not enable that gate in this phase.

## R2 question-pack review

A GitHub-only dry-run inspected three R2 practice PDFs:
- PHY 103: 20 structurally valid items with answer-key entries; all 20 passed.
- GEO 101: 19 valid items; question 4 was rejected because its stem/four-option structure was incomplete.
- CHM 101: 81 structurally valid items from 86 answer-key entries; five items were rejected for incomplete stem/four-option structure. The inspected answer-key baseline was updated to 86 after review.
- The dry-run validated 120 items: PHY 103 (20), GEO 101 (19) and CHM 101 (81).
- The explicitly approved staging import completed: **120 questions and 480 options inserted as review/draft records across three draft question sets**.
- Zero questions were published. Five CHM 101 items and one GEO 101 item were excluded because their stem/four-option structure was incomplete.

## Official FUNAAB source references

The following official university sources were located as evidence inputs for future catalogue reconciliation:
- 2019–2022 University Calendar, `third.pdf`: https://funaab.edu.ng/wp-content/uploads/third.pdf
- 2019–2022 University Calendar, `fifth.pdf`: https://funaab.edu.ng/wp-content/uploads/fifth.pdf
- 2019–2022 University Calendar, `sixth.pdf`: https://funaab.edu.ng/wp-content/uploads/sixth.pdf
- FUNAAB OpenCourseware: https://funaab.edu.ng/opencourseware/

These sources are historical snapshots (the calendar is 2019–2022 and OpenCourseware was last updated in 2010). They can support course-title and historical curriculum evidence, but must not be treated as proof of current programme offerings without a newer official source.

## National course catalogue

The 377-institution directory is not a 377-institution course catalogue. The committed academic snapshot contains 174 course rows associated with FUNAAB; it does not establish official course lists for all 377 institutions. Course titles, programme/department relationships, level and semester assignments must be backed by institution-published sources. Placeholder course titles and unsupported mappings remain inactive/pending review.

The latest coverage report found course rows for only **1 of 377 institutions**; **376 institutions have no course catalogue** in the committed snapshot. Of the 174 FUNAAB course rows, 11 have verified official-scope evidence, 101 have placeholder titles, and 163 lack official level or programme-scope evidence. No institution currently has a fully verified course catalogue. The coverage validator also rejects duplicate institution IDs, course rows linked to unknown institutions, duplicate course codes within an institution, missing course codes/titles, malformed metadata, invalid level codes and active courses without complete official evidence. It recognizes university 100–600 levels and ND/HND/NCE levels for polytechnics and colleges.

The national coverage audit emits an institution-by-institution report showing:
- institutions with any course rows versus institutions without a course catalogue;
- course rows with verified official scope sources;
- placeholder course titles;
- missing official level and programme-scope evidence.

Do not claim national course-catalogue completion until every institution in scope has an authoritative course list and every imported course/offering passes the evidence checks. Do not fabricate course rows or infer level from course-code prefixes.

## Topics and subtopics

- 43 topics and 39 subtopics were inserted from the R2 evidence extraction as draft records.
- 45 topic candidates and 44 subtopic candidates were detected; existing/duplicate candidates were skipped where appropriate.
- 12 PDFs need OCR/manual review; 85 did not yield reliably numbered headings and require manual outlines or better source files.
- All imported records remain drafts; no topic or subtopic was published.
- Preserve source PDF key, ETag, course identity and extracted heading evidence for every imported record.

## Phase 2 acceptance checks

1. Verify schema, table presence, row totals and foreign-key relationships in Turso.
2. Verify every topic belongs to a valid course; every subtopic belongs to a topic; every question's optional topic/subtopic/source references are valid and course-consistent.
3. Verify every multiple-choice question has exactly four options and a correct-answer key matching one of those options.
4. Verify published questions meet the same answer/option requirements.
5. Verify each question set's declared count equals its actual items; published sets contain only published questions.
6. Produce a fresh R2 evidence report and a review-only mapping plan for every course-material PDF.
7. Re-review the single unlinked R2 metadata row; if no strong course-code evidence exists, preserve it as a documented manual-review exception. Keep the 29 duplicate rows classified as duplicates.
8. Produce a national course-catalogue coverage report for all 377 institutions; verified course data for every institution remains an outstanding release gate.
9. Preserve all evidence-incomplete courses as inactive and all unreviewed question packs as draft/review.
10. Keep Practice, Mock Exams, Materials navigation and question generation restricted to reconciled content.
11. Run the focused academic tests and read-only GitHub Actions audits; attach artifacts to PR #766.

## Current outstanding items

- R2 registry reconciliation is complete: 139 metadata rows comprise 109 linked, 29 duplicates and 1 unlinked manual-review exception. Targeted OCR still found no reliable course code for that file, so it remains intentionally unassigned rather than being guessed.
- The post-import read-only Turso audit passed: 43 topics and 39 subtopics are drafts, with zero malformed titles, zero orphan topic/subtopic relationships and zero published topic/subtopic records.
- The national institution directory is complete at 377 entries, but institution-specific course catalogues are not: the committed course snapshot currently contains course rows only for FUNAAB.
- Of 174 FUNAAB course rows, 173 remain inactive pending official evidence review. Do not activate rows without verified title, programme scope and level evidence.
- The 377-institution directory is present; institution-specific course catalogues remain missing for 376 institutions. FUNAAB has 174 course rows, of which 11 have verified official evidence, 101 still have placeholder titles, and 163 lack level or programme-scope evidence.
- Twelve PDFs still need OCR/manual review and 85 PDFs need reliable topic-outline evidence; no further extraction will run automatically.
- Student-facing and Admin academic-content release acceptance remains gated on the reconciled dataset and a later authorized release.

## Safety
The R2 topic-extraction workflow is manual-only, dormant by default and hard-coded read-only; it no longer runs on pushes or pull requests. No D1 reads or writes, no Cloudflare Worker deployments, no payment operations, no R2 object mutations, and no merge were performed by this phase. The explicitly authorized Turso operations inserted only draft topics/subtopics and review-only question records; no newly imported academic record was published. The retired Supabase project is never accessed.


The first post-import live audit overlapped with the import and saw a transient partial snapshot (423 questions, 1,796 options and one set-count mismatch), so it failed closed. The subsequent read-only audit completed successfully and confirmed 450 questions, 1,800 options, 420 review questions, 30 published questions, seven sets, zero set-count mismatches and zero invalid answer/option relationships.
