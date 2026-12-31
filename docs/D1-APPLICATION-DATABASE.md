# PRIME CBT application database on Cloudflare D1

## Target ownership

- **Cloudflare D1 (binding DB) is the main application/operational database.** It owns student profiles and personal academic records (matriculation number, faculty, department, programme and level), the Nigerian institution directory used by student profiles, student course selections, course registrations and enrolments, subscriptions, payments and verification history, premium entitlements, admin accounts/roles/permissions, referrals, community records, notifications, study plans, learning progress, material metadata and R2 object references, durable exam attempts/results, AI usage accounting, provider-key configuration, application settings and audit events.
- **Turso is the dedicated academic-content database.** It owns the canonical academic course/content catalogue used by Practice, Mock Exams, Materials topic navigation and question generation: course offerings, syllabus topics/subtopics, question banks/options/explanations, source records and question sets. D1 may retain minimal course-reference rows needed by student registrations and operational foreign keys; those are projections, not a second authority for question content.
- D1 remains authoritative for institutions, faculties, departments, programmes and academic levels because student profiles and enrolments depend on those operational records. Turso may keep reference copies of these directory rows for academic-content foreign keys; D1 is the source of truth for those copies.
- Supabase Auth remains the identity provider only: sign-in, Google OAuth, OTP, password recovery, session issuance and token refresh. D1 stores the Supabase Auth subject in auth_user_id; it does not store passwords, refresh tokens or authentication secrets.
- Cloudflare R2 stores PDF and other file binaries. D1 stores their metadata and object references; extracted academic topics/questions belong in Turso once imported and reconciled.
- Cloudflare Durable Objects own live exam/session coordination.
- Browser IndexedDB remains a bounded cache, never an authority for payment, entitlement, identity or permanent exam records.

## First D1 schema migration

migrations/0001_prime_cbt_application_core.sql is an additive SQLite/D1 schema foundation. It creates the agreed operational domains, uses stable text IDs, stores monetary amounts in minor units, validates status values and JSON, adds lookup indexes, and uses restrictive foreign keys to avoid cascading deletion of payment, entitlement, enrollment or audit history.

The student primary key is the Supabase Auth subject. Profile rows can be provisioned when an authenticated user first reaches an application endpoint. No credentials or auth session material is copied into D1.

## Important cutover boundary

The D1 application schema and Turso academic schema are provisioned, but not every application feature has been cut over. Existing Worker handlers and browser clients still contain Supabase PostgREST/RPC calls. Each feature must be moved behind an authenticated Worker API and tested before its old database dependency is removed. Do not redirect old PostgREST calls to the new Auth project.

The live read-only inventory on 2026-12-31 confirmed 377 D1 institutions, 11 faculties, 54 departments, 56 programmes and 6 academic levels. The same audit found zero rows in D1 `courses`, `department_courses`, `course_syllabus_topics`, `learning_topics`, `learning_lessons`, `learning_question_drafts` and `material_topics`. Turso's academic schema was present but had no imported institution/course/topic/question content; only its seeded question categories existed. The audit counted schema and row totals only; it did not inspect student or payment row contents. `question_bank` was not included in that earlier row-count list, so its live count must not be inferred from that report.

No old-Supabase export is assumed. The old Supabase project is retired and must not be queried, reconnected, restored or used as a migration source. Historical operational records can only be restored from an independently available export, backup, R2 object, or other verified source; never fabricate missing rows.

D1's institutional directory remains canonical. Turso's directory tables are reference structures for academic-content foreign keys, not a competing student-profile authority. Course/topic/question content belongs in Turso only after a verified source is available and the import has been reconciled. Until then, do not switch Practice, Mock Exams, Materials or question-generation reads to an empty Turso catalogue.

## Required feature cutover order

1. Student profile and academic catalogue provisioning. The authenticated `/api/student-profile` Worker endpoint now provisions and reads the D1 profile and accepts a strict whitelist of student-editable fields; the existing profile page is not switched over until the Auth project/token continuity and academic catalogue parity are verified.
2. Courses, selected courses, course registrations and enrolments.
3. Subscription, payment verification and entitlement reads/writes. Keep payment provider verification server-side and preserve immutable transaction references.
4. Admin accounts, roles, permissions and audit records.
5. Referrals and community/social data.
6. Study plans, learning progress, notifications and AI usage accounting.
7. Referral API now uses D1 for referral codes, hashed click attribution, registrations and reward accounting; Supabase remains only for bearer-token validation. Paid-conversion updates still need to be connected to the verified payment flow.
8. Remove remaining legacy PostgREST/RPC dependencies only after route-level parity tests and live verification.

## Deployment safety

- Apply D1 migrations with Wrangler's tracked migration mechanism; never use d1 execute with destructive SQL or reset the database.
- Before applying to production, inspect the remote schema and migration history. This migration is additive and idempotent at the object-creation level, but Wrangler still tracks its execution.
- Do not deploy a Worker release that assumes a feature has moved before its D1 adapter and tests are present.
- Keep the existing Auth project and existing Auth users intact.