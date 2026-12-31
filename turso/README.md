# PRIME CBT — Turso Academic Content

Turso is the authoritative database for academic catalogue and assessment content used by Practice, Mock Exams, Materials topic navigation, and question generation.

## Ownership boundary

Turso is the dedicated academic-content database for course offerings, syllabus topics/subtopics, question banks/options/explanations, past-question sources and question sets used by Practice, Mock Exams, Materials topic navigation and question generation. It also currently contains the R2 course-material registry metadata. PDF binaries remain in Cloudflare R2.

**D1 remains the main application database; it is the intended operational authority.** D1 owns student profiles and academic attributes, matriculation numbers, course selections/registrations/enrolments, payments, subscriptions, entitlements, admin permissions, community, notifications, study plans, learning progress, exam history, AI usage, provider-key configuration, settings and audit records. D1 is authoritative for institutional directory rows as the target operational system of record, and owns application-facing material metadata. The verified faculty/department directory backfill into D1 has completed; Turso retains its directory reference rows for academic-content relationships. D1 migration 0018 adds `material_registry` as the target for R2 intake metadata; the post-deploy import verifies R2 keys, sizes, ETags and duplicate links before copying metadata only.

**The live directory and material metadata are not yet reconciled.** D1 now has 377 institutions, 1,997 faculties and 9,855 departments after the verified additive backfill. Before the backfill, D1 had 11 faculties and 54 departments. Turso retains 377 institutions, 1,997 faculties and 9,855 departments. D1 and Turso both have 56 programmes and 6 academic levels. Turso currently holds 139 `course_materials` registry rows and 11,787 `content_external_ids` mappings, while D1's `materials` table has 0 rows. The mappings identify 1,986 faculty and 9,801 department records imported from `repo_static_academics`. Do not treat the Turso directory or registry as a second long-term authority; reconcile stable IDs and relationships, then backfill verified operational directory and material metadata into D1 without deleting source rows.

The 2026-12-31 read-only audit found no courses, offerings, topics, subtopics or questions in Turso; it found 4 seeded question categories and 2 content import batches. Of the 139 material registry rows, 110 are pending review and 29 are marked duplicate; all 139 are unmapped to a course. Filename analysis found 51 candidate course codes, which must be validated before creating catalogue records. The 139 R2 PDF objects total 395,265,208 bytes with 110 unique ETags. Original R2 objects and duplicates are retained. Course-code/title candidates must be reviewed before any course or question records are created. Do not switch live Practice, Mock Exams, Materials or question generation reads to Turso until verified course and question content has been imported and reconciled.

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
