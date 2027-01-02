# PRIME CBT — Turso Academic Content

Turso is the authoritative database for academic catalogue and assessment content used by Practice, Mock Exams, Materials topic navigation, and question generation.

## Ownership boundary

Turso is the dedicated academic-content database for course offerings, syllabus topics/subtopics, question banks/options/explanations, past-question sources and question sets used by Practice, Mock Exams, Materials topic navigation and question generation. It also currently contains the R2 course-material registry metadata. PDF binaries remain in Cloudflare R2.

**D1 remains the main application database; it is the intended operational authority.** D1 owns student profiles and academic attributes, matriculation numbers, course selections/registrations/enrolments, payments, subscriptions, entitlements, admin permissions, community, notifications, study plans, learning progress, exam history, AI usage, provider-key configuration, settings and audit records. D1 is authoritative for institutional directory rows as the target operational system of record, and owns application-facing material metadata. The verified faculty/department directory backfill into D1 has completed; Turso retains its directory reference rows for academic-content relationships. D1 migration 0018 adds `material_registry` as the target for R2 intake metadata; the post-deploy import verifies R2 keys, sizes, ETags and duplicate links before copying metadata only.

**Academic directory and institution-level levels are now imported and verified in Turso.** Current verified catalogue totals: 377 institutions, 1,997 faculties, 9,855 departments, 56 programmes, and 2,262 academic-level rows (six supported levels, 100–600, for each of the 377 institutions). The additive D1-to-Turso catalogue import passed and verified all 377/1,997/9,855/56 source rows without overwriting conflicts. The 2,262 level rows were seeded idempotently. D1 remains the operational directory authority; Turso keeps the academic-content copy for content relationships. Keep stable IDs and relationships reconciled; do not delete source rows.

**Course catalogue and question-bank baseline (requires a fresh audit).** The repository's latest Turso verification contract expects 40 FUNAAB course records (1 active and 39 inactive pending review), 39 evidence-backed programme/level offerings, 139 R2 material-registry rows (83 linked, 29 marked duplicate, and the remainder awaiting mapping/review), and 330 question records with 1,320 options. Of the questions, 30 are published and 300 remain in review; four question sets are expected, with one published and three drafts. These are the last recorded verification targets encoded in `scripts/verify-turso-content-imports.mjs` and its tests—not a claim that a fresh live audit has just run. Run the Phase 2 Turso validation workflow before treating these counts as current.

Course offerings must be supported by official programme/level evidence; never infer a course's level from its code. Keep unverified courses inactive and question packs in review/draft. A published question must have four options and a matching answer key; a published set may contain only published questions. Phase 2 adds automated checks for course/topic/question/source/set relationship integrity. The national directory is present, but a complete verified course catalogue for every Nigerian institution, complete syllabus topic/subtopic coverage, and broad question-bank coverage remain outstanding. Do not switch Practice, Mock Exams, Materials topic navigation or question generation to unverified content.

R2 remains the file store: PDFs and course materials stay in `prime-cbt-pdfs`; Turso stores only academic records and R2 object metadata/references. No PDF bytes are copied into Turso or D1.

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
