# PRIME CBT — Turso Academic Content

Turso is the authoritative database for academic catalogue and assessment content used by Practice, Mock Exams, Materials topic navigation, and question generation.

## Ownership boundary

Turso is the dedicated source of truth for academic course and assessment content used by Practice, Mock Exams, Materials topic navigation and question generation. It stores:
- canonical course codes, titles, descriptions, credits and prerequisites;
- course offerings by programme, academic level, session and semester;
- course syllabus topics and subtopics;
- questions, answer options, correct answers and explanations;
- past-question sources and examination metadata;
- practice, revision, quiz and mock-exam question sets;
- categories, source references, import batches and source-to-target ID mappings.

**D1 remains the main application database.** D1 owns student profiles and academic attributes, matriculation numbers, the authoritative institutional directory (institutions, faculties, departments, programmes and levels), course selections/registrations/enrolments, payments, subscriptions, entitlements, admin permissions, community, notifications, study plans, learning progress, exam history, AI usage, provider-key configuration, settings and audit records. D1 is authoritative for institutional directory rows; Turso may hold reference copies for academic-content foreign keys. Any minimal D1 course rows needed for student registration are operational projections, not a second authority for questions or syllabus content.

Supabase is authentication-only. R2 stores PDF/file binaries. D1 stores material metadata and R2 object references; Turso stores verified structured academic content extracted from those files. Turso does not own student identities, sessions, payments, subscriptions, entitlements, exam attempts or student progress.

The schema migration has been applied, but the read-only production audit on 2026-12-31 found no imported institution/course/topic/question content in Turso; only seeded question categories were present. D1's institutional directory contains 377 institutions, 11 faculties, 54 departments, 56 programmes and 6 academic levels. The audited D1 course/content tables were empty. Do not switch live Practice, Mock Exams, Materials or question-generation reads to Turso until verified source content has been imported and reconciled. The retired old Supabase project is not a migration source and must never be accessed.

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
