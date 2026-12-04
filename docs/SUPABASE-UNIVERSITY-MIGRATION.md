# PRIME CBT University — Supabase project migration runbook

## Scope and project identities

This runbook covers **PRIME CBT University only**.

- Source (live; do not modify or pause): `xuofkjjhupgmrphzgyun` — PostgreSQL 17, region `eu-west-1`.
- Destination (new; migration target): `ibuqvaqlkpcqqreybiec` — PostgreSQL 17, region `eu-central-1`.
- Destination organisation: `primetheweb3guy@gmail.com`.
- **Do not touch** PRIME EduHub project `pcyrkqzqbryvfmdxyvg`.

Destination was checked on 2026-12-04: `ACTIVE_HEALTHY`, no public tables, and no migration history. No production app configuration has been changed.

## Source inventory captured

Read-only inspection found:
- 109 public tables, all with RLS enabled; 2 views.
- 88 recorded database migrations.
- 20 active Edge Functions.
- Installed extensions: `pgcrypto`, `pg_stat_statements`, `pg_net`, `supabase_vault`, `uuid-ossp`, `pg_cron`, `plpgsql`.
- Approx. 869 Auth users and 843 Storage objects across `avatars` and `materials` (about 1.43 GB in materials).
- Realtime publication covers 22 tables; scheduled jobs and provider settings need separate verification/configuration.

Important repository drift: the current `supabase/migrations` directory contains only a subset of the migration history recorded by the live database. Do not assume that simply running the checked-in migration files recreates the live schema. First capture a fresh schema dump from the live source and compare it with the repo.

## Migration safety rules

1. Keep the source project and production application running until the final cutover is explicitly approved.
2. Do not delete, truncate, pause, or overwrite source data.
3. Do not switch production environment variables during preparation.
4. Never commit database URLs, database passwords, service-role/secret keys, OAuth secrets, Paystack keys, Brevo keys, or push credentials.
5. Perform dump/restore on a trusted machine with encrypted local storage. Do not paste credentials or dump contents into chat.
6. Use a consistent snapshot for schema/data export. Before final cutover, schedule a short write freeze or perform a final delta sync so new student activity is not lost.
7. Preserve UUIDs and Auth user IDs. Validate password hashes and identities; do not recreate accounts by asking students to sign up again.
8. Treat Auth, Storage objects, Auth provider settings, Edge Function secrets, Realtime, cron jobs, and external integrations as separate migration workstreams.
9. No public Storage buckets or public file URLs as a shortcut. Preserve existing access policies.

## Phase 0 — readiness and backup (no production writes)

- Confirm both project refs and regions in the Dashboard.
- Take/verify a recoverable backup of the source.
- Capture source schema, data, roles/grants, extensions, migration history, Auth configuration, Storage bucket definitions/policies, Realtime publication, cron definitions, Edge Function source and secrets inventory.
- Review all source migrations and reconcile the missing repository history before applying anything to destination.
- Confirm destination plan/quotas and available disk/storage capacity.

## Phase 1 — database schema rehearsal

Use the current Supabase CLI documentation and a secure local shell. Supabase's platform migration/backup guides describe using `supabase db dump` and restoring with PostgreSQL tools. Use the source and destination connection strings from their respective Supabase Connect dialogs; keep them in local environment variables only.

Suggested export artifacts (store securely; never commit):
- roles/grants dump
- schema dump
- data dump

Restore first into the **empty destination** only after reviewing the generated SQL and confirming extension availability/version compatibility. Do not restore over a non-empty destination without a separate approved plan. If the CLI dump excludes or filters platform-managed schemas, use the documented Auth/Storage migration paths rather than trying to copy Supabase internal tables manually.

The source has `pg_net` and `pg_cron` installed but the destination currently does not. Enable/verify required extensions and their supported versions before restoring dependent objects. The source and destination both run PostgreSQL 17, but extension versions differ (for example `supabase_vault`).

## Phase 2 — data and Auth validation

Compare row counts for every table, primary/foreign-key integrity, sequences/identity counters, RLS policies, grants, indexes, triggers, views and functions. Validate critical records including profiles, questions, CBT sessions/answers, results, quiz challenges/attempts, notifications, payments, plan entitlements and admin settings.

Validate Auth user count, user IDs, email/phone identities, password hash preservation, provider identities, MFA factors and relevant Auth settings. Test login using controlled test accounts before cutover. JWTs/sessions may need re-authentication depending on key/config changes; communicate this before any cutover.

## Phase 3 — Storage and platform services

- Recreate the `avatars` and `materials` buckets with matching privacy, limits and MIME rules.
- Transfer objects separately, preserving bucket/key paths and metadata; compare object counts and checksums/sizes.
- Recreate Storage RLS policies and test signed/public URL behavior.
- Deploy the 20 Edge Functions from reviewed source; configure each destination secret separately through the Dashboard/secure secret manager.
- Recreate Auth providers, redirect URLs, SMTP/email templates, URL configuration, CAPTCHA/MFA settings as applicable.
- Recreate Realtime publication membership.
- Recreate cron jobs only after confirming they will not send duplicate emails, push notifications, or payment actions during rehearsal.
- Reconfigure Paystack, Brevo, push notifications, AI provider keys, webhook URLs, and any third-party callbacks to point to the destination only at cutover.

## Phase 4 — staging tests and cutover

Run end-to-end tests against destination with non-production/test accounts:
- signup, email verification, login, logout, password reset and Google OAuth
- profile/college/department/course setup
- question browsing, practice, timed CBT, answer saving, scoring and result history
- quiz challenge lifecycle, announcements, retakes and rankings
- premium/Elite/test-account controls and payment verification (sandbox)
- materials upload/download, reading progress and PDF conversion
- AI tutor, AI tools, quotas and usage logs
- admin controls, notifications, email and push flows
- RLS isolation between students and admin roles
- Cloudflare Worker/API integration and error/latency monitoring

Cutover only after a final source backup, a short write freeze/final delta sync, matching critical counts, and explicit owner approval. Update only the PRIME CBT University runtime configuration. Keep a documented rollback path to the still-intact source.

## Current blocker / next operator action

The connected Supabase management interface can inspect projects and execute SQL, but it does not expose a safe full-project database dump/restore or bulk Auth/Storage-object transfer operation. The actual bulk export/restore therefore needs to run through Supabase CLI/PostgreSQL tools and Storage transfer tooling on a trusted machine, with the project connection strings kept private. This repository PR prepares the audited plan; it does not claim that data has been copied.

## References

- Supabase migration guide: https://supabase.com/docs/guides/platform/migrating
- Supabase backup and restore: https://supabase.com/docs/guides/platform/migrating-within-supabase/backup-restore
- Supabase CLI database dump: https://supabase.com/docs/reference/cli/supabase-db-dump
- Supabase Auth user management: https://supabase.com/docs/guides/auth/managing-user-data
- Supabase Storage S3 compatibility: https://supabase.com/docs/guides/storage/s3/compatibility
