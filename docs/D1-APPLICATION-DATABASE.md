# PRIME CBT application database on Cloudflare D1

## Target ownership

- **Cloudflare D1 (binding DB) is the main application/operational database and the target operational authority.** It owns student profiles and personal academic records, matriculation numbers, the institutional directory used by student profiles, course selections/registrations/enrolments, subscriptions, payments and verification history, premium entitlements, admin accounts/roles/permissions, referrals, community, notifications, study plans, learning progress, material metadata and R2 object references (including the R2 intake/duplicate-review `material_registry`), exam attempts/results, AI usage accounting, provider-key configuration, settings and audit events.
- **Turso is the dedicated academic-content database.** It is the current academic-content workspace for course offerings, syllabus topics/subtopics, question banks/options/explanations, source records and question sets used by Practice, Mock Exams, Materials topic navigation and question generation. It also currently holds the R2 course-material registry metadata; PDF binaries remain in R2.
- **Directory reconciliation is not complete.** D1 is the target authority for the operational institution directory, but the live audit shows Turso currently has a much larger faculties/departments dataset. Do not declare D1 directory cutover complete until the Turso records and `content_external_ids` mappings have been reconciled and the missing verified directory rows have been safely backfilled into D1. After parity is verified, Turso can retain the directory references required by academic-content foreign keys.
- Supabase Auth remains the identity provider and is authentication-only: sign-in, Google OAuth, OTP, password recovery, session issuance and token refresh. D1 stores the Supabase Auth subject in `auth_user_id`; it does not store passwords, refresh tokens or authentication secrets.
- Cloudflare R2 stores PDF and other file binaries. D1 is the target owner of application-facing material metadata and R2 object references. The Turso `course_materials` registry is currently a source for reconciliation, not a reason to duplicate or delete files.
- Cloudflare Durable Objects own live exam/session coordination.
- Browser IndexedDB remains a bounded cache, never an authority for payment, entitlement, identity or permanent exam records.

## First D1 schema migration

migrations/0001_prime_cbt_application_core.sql is an additive SQLite/D1 schema foundation. It creates the agreed operational domains, uses stable text IDs, stores monetary amounts in minor units, validates status values and JSON, adds lookup indexes, and uses restrictive foreign keys to avoid cascading deletion of payment, entitlement, enrollment or audit history.

The student primary key is the Supabase Auth subject. Profile rows can be provisioned when an authenticated user first reaches an application endpoint. No credentials or auth session material is copied into D1.

## Important cutover boundary

The D1 application schema and Turso academic schema are provisioned, and the Practice/CBT course and question paths have been moved behind authenticated Worker APIs. Course discovery is filtered by the student's institution, programme and academic level; only published question sets are served. Durable Objects coordinate live sessions, while D1 stores permanent attempts and results. Supabase is intended to remain authentication-only, but remaining non-CBT PostgREST/RPC dependencies still require a separate codebase audit before declaring the entire app cut over. Never redirect old PostgREST calls to the new Auth project.

The read-only production audit on 2026-12-31 reported:
- Pre-backfill D1 snapshot: 377 institutions, 11 faculties, 54 departments, 56 programmes and 6 academic levels. After the verified additive backfill, D1 had 377 institutions, 1,997 faculties, 9,855 departments, 56 programmes and 6 academic levels. The two NUC-approved 2025/2026 FUNAAB undergraduate programmes Cooperative Studies and Development Studies have since been added with their corresponding departments; the current FUNAAB directory contains 58 programmes. D1 `courses`, `course_topics`, `department_courses`, `course_syllabus_topics`, `learning_topics`, `learning_lessons`, `learning_question_drafts`, `material_topics`, `materials`, `question_bank` and `exam_attempts` each had 0 rows.
- Turso: 377 institutions, 1,997 faculties, 9,855 departments, 56 programmes and 6 academic levels. It had 0 courses, offerings, prerequisites, topics, subtopics, question sources, question sets, questions, options and question-set items; it had 4 seeded question categories, 139 `course_materials` registry rows, 2 import batches and 11,787 external-ID mappings. The mappings are from `repo_static_academics`: 1,986 faculties and 9,801 departments.
- R2: 139 course-material PDF objects, 395,265,208 bytes total, 110 unique ETags. Duplicate objects are retained; no R2 object was deleted.
- Turso `course_materials`: 110 records are `pending_review`, 29 are marked `duplicate`; all 139 are currently unmapped to a course. The 139 registry rows have 110 unique ETags. The read-only R2 filename report found 51 distinct course-code candidates; these are hints only, not validated course records.
- D1-only operational counts at audit time: 0 exam attempts, 0 AI usage events, 0 AI usage reservations, 0 PDF page-explanation cache rows and 0 D1 `api_keys` rows. These are row counts only; provider secret values and student/payment record contents were not read.

The faculty and department reconciliation is complete: D1 and Turso both hold 377 institutions, 1,997 faculties and 9,855 departments. The current FUNAAB programme directory contains 58 programme rows in both D1 and Turso. D1 has 6 global academic levels; Turso has 2,262 institution-specific level rows. The R2 registry contains 139 objects (110 unique ETags and 29 duplicate objects). The latest evidence-based mapping linked 79 material records to courses; 31 non-duplicate material records remain unassigned for review, and 29 duplicate objects remain retained without being deleted or modified. The D1 registry reconciliation verified all 139 rows, with no missing rows and no R2 object modifications. Do not copy PDF binaries into D1 or delete/rewrite the Turso source registry.

Current academic-content snapshot (2027-01-01): D1 and Turso each contain 40 FUNAAB course records and 39 programme-specific course offerings. Five additional official-catalogue-backed course identities (CHM 104, FIS 201, FWM 201, WMA 201 and WMA 202) were added inactive and pending academic/programme review; no offerings or Practice access were created for them. ANP 101, *Introductory Animal Physiology I*, has verified 100-level offerings across all 13 active B.Agric. programmes and remains the only active course. ANP 102, *Introductory Animal Physiology II*, has verified 100-level offerings across the same 13 B.Agric. programmes. AEM 201, *Principles of Agricultural Economics*, is mapped at 200 level to Agricultural Administration and Agricultural Economics and Farm Management. AEM 301, *Principles of Production Economics*, is mapped at 300 level to Agricultural Administration. CHM 101 and CHM 102 are mapped at 100 level to Agricultural Administration. ANP 102, AEM 201, AEM 301, CHM 101, CHM 102, ABG 311, ABG 321, BIO 101, STS 201 and MTS 105 now have verified programme/level offerings but remain inactive until their question content is reviewed and published. The other 29 inactive courses still need programme/level scope evidence. ANP 101's original-practice question set has 30 published questions and 120 options; it is explicitly not labelled an official past paper. Across four question sets there are 330 questions, 1,320 options and 330 set items: 30 published and 300 still in review. Do not activate or publish the remaining records merely to make the catalogue look complete.

No old-Supabase export is assumed. The old Supabase project is retired and must not be queried, reconnected, restored or used as a migration source. Historical operational records can only be restored from an independently available export, backup, R2 object or other verified source; never fabricate missing rows.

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