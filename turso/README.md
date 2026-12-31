# PRIME CBT — Turso Academic Content

Turso is the authoritative database for academic catalogue and assessment content used by Practice, Mock Exams, Materials topic navigation, and question generation.

## Ownership boundary

Turso stores:
- institutions, faculties, departments and programmes (academic catalogue context);
- 100L–600L academic levels and course-to-programme/level offerings;
- course codes, titles, descriptions, credits and prerequisites;
- course topics and subtopics;
- questions, answer options, correct answers and explanations;
- past-question sources and examination metadata;
- practice, revision, quiz and mock-exam question sets;
- categories, source references, import batches and source-to-target ID mappings.

Turso does **not** own student identities, authentication, sessions, payments, subscriptions, entitlements, exam attempts or student progress. Supabase remains authentication-only; D1 owns application/student operational data; R2 stores PDFs and other files. Academic records in D1 or legacy sources must be migrated and verified before application reads are switched to Turso.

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
