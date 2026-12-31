# PRIME CBT application database on Cloudflare D1

## Target ownership

- Cloudflare D1 (binding DB) is the system of record for student profiles and academic records, course selections and enrolments, subscriptions, payment and verification history, premium entitlements, admin authorization, referrals, community records, notifications, study plans, learning progress, question banks, materials metadata, durable exam history, AI usage accounting, settings and audit events.
- Supabase Auth remains the identity provider only: sign-in, Google OAuth, OTP, password recovery, session issuance and token refresh. D1 stores the Supabase Auth subject in auth_user_id; it does not store passwords, refresh tokens or authentication secrets.
- Cloudflare R2 stores PDFs and user files.
- Cloudflare Durable Objects own live exam/session coordination.
- Browser IndexedDB remains a bounded cache, never an authority for payment, entitlement, identity or permanent exam records.

## First D1 schema migration

migrations/0001_prime_cbt_application_core.sql is an additive SQLite/D1 schema foundation. It creates the agreed operational domains, uses stable text IDs, stores monetary amounts in minor units, validates status values and JSON, adds lookup indexes, and uses restrictive foreign keys to avoid cascading deletion of payment, entitlement, enrollment or audit history.

The student primary key is the Supabase Auth subject. Profile rows can be provisioned when an authenticated user first reaches an application endpoint. No credentials or auth session material is copied into D1.

## Important cutover boundary

This migration is schema foundation, not a completed application cutover. Existing Worker handlers and browser clients still contain Supabase PostgREST/RPC calls. Each feature must be moved to D1 behind an authenticated Worker API and tested before its old database dependency is removed. Do not change SUPABASE_URL globally: it must point to the new Auth project for Auth endpoints, while old PostgREST calls must be individually replaced rather than redirected to an empty Auth project.

No old-Supabase export is assumed. Existing user identities continue to authenticate through the configured new Supabase Auth project. Historical operational records can only be restored from an independently available export, backup, R2 object, or other verified source; never fabricate missing rows.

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
## Admin Panel D1 control-plane foundation

`migrations/0005_admin_panel_control_plane.sql` adds the D1-owned control-plane tables required by the PIN-authenticated Admin Panel: PIN hash and lockout state, key/value settings and flags, sub-admin grants and invitations, activity history, unlimited-access grants, and premium subscription audit history. It is additive and deliberately does not seed a PIN or copy any user/payment records. The PIN is provisioned through a secure server-side setup flow and is never committed to source control.

This migration is only the schema foundation. The Admin API still requires a route-by-route D1 data-access replacement and parity tests before the Worker can switch away from legacy PostgREST. Do not remove its current database dependency until that replacement is complete and verified.


## Academic catalogue phase 1 additions

- `migrations/0006_content_studio_catalogue.sql` preserves departmental course identities and native learning topics/lessons separately from canonical question-bank courses.
- `migrations/0007_course_syllabus_topics.sql` adds the distinct canonical syllabus-topic catalogue used by Practice and Materials. PDF-derived material topics remain a separate source and are not collapsed into syllabus or learning topics.
- These are schema and API foundations only. They do not represent a historical row transfer. Course, syllabus-topic, learning-topic and lesson data still require a verified source export, import and count reconciliation before cutover.
