# PRIME CBT — Turso Academic Content

Turso is the authoritative database for academic catalogue and assessment content used by Practice, Mock Exams, Materials topic navigation, and question generation.

## Ownership boundary

Turso is the dedicated academic-content database for course offerings, syllabus topics/subtopics, question banks/options/explanations, past-question sources and question sets used by Practice, Mock Exams, Materials topic navigation and question generation. It also currently contains the R2 course-material registry metadata. PDF binaries remain in Cloudflare R2.

**D1 remains the main application database; it is the intended operational authority.** D1 owns student profiles and academic attributes, matriculation numbers, course selections/registrations/enrolments, payments, subscriptions, entitlements, admin permissions, community, notifications, study plans, learning progress, exam history, AI usage, provider-key configuration, settings and audit records. D1 is authoritative for institutional directory rows as the target operational system of record, and owns application-facing material metadata. The verified faculty/department directory backfill into D1 has completed; Turso retains its directory reference rows for academic-content relationships. D1 migration 0018 adds `material_registry` as the target for R2 intake metadata; the post-deploy import verifies R2 keys, sizes, ETags and duplicate links before copying metadata only.

**Academic directory and institution-level levels are now imported and verified in Turso.** Current verified catalogue totals: 377 institutions, 1,997 faculties, 9,855 departments, 56 programmes, and 2,262 academic-level rows (six supported levels, 100–600, for each of the 377 institutions). The additive D1-to-Turso catalogue import passed and verified all 377/1,997/9,855/56 source rows without overwriting conflicts. The 2,262 level rows were seeded idempotently. D1 remains the operational directory authority; Turso keeps the academic-content copy for content relationships. Keep stable IDs and relationships reconciled; do not delete source rows.

**Live academic-content audit — 2 January 2027, 12:44 UTC.** The Phase 2 GitHub audit read the current Turso catalogue and reported 377 institutions, 58 FUNAAB programmes, 174 FUNAAB course rows (1 active and 173 inactive pending review), and 39 evidence-backed course offerings. The R2 material registry contains 139 PDF metadata rows: 109 linked to course records, 29 marked duplicate, and 1 deliberately unassigned manual-review exception. Targeted OCR did not recover a reliable course code for the remaining PDF, so no guessed course link was created. Duplicate rows are not counted as unlinked pending-review materials. The R2 registry reconciliation also confirmed 148 total R2 objects, 139 course-material PDFs, 139 matching D1/Turso metadata rows, valid duplicate links, and no missing R2 object references. This was a read-only audit; no records or R2 objects were changed.

**Post-import academic content update — 2 January 2027, 14:02 UTC.** The controlled R2 topic extraction inserted 43 topics and 39 subtopics as draft records. A separately approved, structurally validated R2 question import added 120 questions and 480 options as review/draft records: PHY 103 (20), GEO 101 (19) and CHM 101 (81), across three new draft question sets. The live question-bank total is now verified at 450 questions and 1,800 options, with 420 in review and 30 published across seven sets (six draft, one published). The post-import read-only Turso validation passed: all 450 set items reconcile, all multiple-choice questions have four options and valid answer keys, and no newly imported question was published.

**R2 topic extraction update — 2 January 2027:** a controlled extraction scanned 109 linked, pending-review PDFs and imported 43 topics and 39 subtopics as draft records into Turso. The extraction detected 45 topic and 44 subtopic candidates; duplicates/existing records were skipped. Twelve PDFs need OCR/manual review and 85 PDFs need manual outline review. No imported topic or subtopic was published. Verify counts and relationships before enabling student-facing topic practice. The R2 reconciliation reported 0 student-catalog-eligible material rows, with only 1 pending-review record still unlinked; targeted OCR confirmed insufficient evidence for automatic course assignment. It remains a documented manual-review exception. Course offerings must be supported by official programme/level evidence; never infer a course's level from its code. Keep evidence-incomplete courses inactive and unreviewed question packs in draft/review. The Phase 2 verifier checks topic/subtopic/course relationships, question/source/set relationships, answer keys and set counts. All imported topic/subtopic rows remain drafts.

The latest national course-catalogue coverage report found course rows for only 1 of the 377 institutions; 376 institutions have no course catalogue in the committed snapshot. Of the 174 FUNAAB course rows, 11 have verified official-scope evidence, 101 have placeholder titles, and 163 lack official level or programme-scope evidence. No institution has a fully verified course catalogue yet. The national catalogue audit also checks duplicate institution IDs, orphan course-to-institution references, duplicate course codes, missing course titles/codes, malformed metadata, unsupported level codes and active courses without full official evidence. Level validation recognizes university 100–600 levels plus ND, HND and NCE year/level codes so polytechnic and college catalogues are not incorrectly rejected.

The national institution directory is complete at 377 entries, but the separate institution-specific course catalogues are not: course rows currently exist only for FUNAAB. National catalogue completion requires official institution-specific course lists and defensible programme/level/semester mappings; records must not be fabricated. Do not switch live Practice, Mock Exams, Materials topic navigation or question generation to unverified content.

R2 remains the file store: PDFs and course materials stay in `prime-cbt-pdfs`; Turso stores academic records and R2 object metadata/references only. No PDF bytes are copied into Turso or D1.

Supabase is authentication-only. Turso does not own student identities, sessions, payments, subscriptions, entitlements, exam attempts or student progress. The retired old Supabase project is not a migration source and must never be accessed.

## Apply schema

The migration is additive and uses `IF NOT EXISTS` / `INSERT OR IGNORE`; it does not drop tables or delete existing records.

1. Ensure the Turso database is `primecbt-academic`.
2. Set `TURSO_DATABASE_URL` and `TURSO_AUTH_TOKEN` in the local shell or secure CI environment. Never commit either value.
3. Run:

```bash
npm install
npm run migrate:turso
```

The runner creates `turso_schema_migrations`, applies `0001_academic_content.sql` once, and prints the resulting table list. It is safe to run again.

## Required post-migration checks

- Confirm all expected tables exist.
- Compare source and target counts for institutions, departments, programmes, courses, levels, topics, subtopics, question sets, questions and options.
- Verify every course, topic, subtopic, question, option and question-set relationship.
- Confirm each course has the correct 100L–600L offering(s); do not infer a course's level from its course code.
- Confirm question option keys and correct answers agree, and explanations and source metadata survive.
- Reconcile all skipped/failed records before switching any production reads.

## Data migration policy

This migration creates the schema only. It deliberately does not fabricate course/topic/question data or copy application/student data into Turso. The source catalogue and question banks must be exported from their current authoritative source, transformed with stable source IDs, imported in batches, and reconciled using `content_import_batches` and `content_external_ids`. Do not delete or modify source records during migration.

## Runtime integration

The Cloudflare Worker should use its existing `@libsql/client/web` dependency with the `TURSO_DATABASE_URL` and `TURSO_AUTH_TOKEN` secrets. Keep Turso queries behind server-side handlers; never expose the auth token to browser code. Switch Practice, Mock Exams, Materials and question generation to Turso only after migration reconciliation passes.
