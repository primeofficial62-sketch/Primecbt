# PRIME CBT unified pathway authentication — implementation notes

## Product rules
- Users choose a pathway before they sign in or register.
- The two permanent pathways are University Learning and External Examinations.
- Each account belongs to exactly one pathway. There is no account conversion, pathway switch, or cross-pathway dashboard access.
- University student, lecturer, HOC, AHOC, and existing administrator access must remain intact.
- Both pathways are intended to support email/password and Google sign-in.

## Current branch work
- Added `pathway.html` as the pathway-selection entry page.
- Routed the public Get Started page's create-account and sign-in actions through pathway selection.
- Added an isolated External Examinations auth page and home shell.
- All changes are on `auth/unified-pathways-foundation`; nothing has been merged or deployed.

## Production blockers — must be resolved before enabling External Examinations
1. The current database pathway is represented in client-writable `raw_user_meta_data`. This cannot be an authorization boundary.
2. The existing `handle_new_user()` trigger skips University profile creation for metadata-tagged External Examinations accounts, but it does not create the External Examinations profile.
3. The `issue_student_id_for_user()` trigger runs for every Auth user and currently assigns a University student ID to External Examinations accounts. This must be scoped to University accounts before launch.
4. Existing RLS policies on `external_exam_profiles` allow any authenticated user to insert their own External Examinations profile. Pathway eligibility must be enforced server-side.
5. The External Examinations Google OAuth flow must establish a trusted pathway before the Auth user-created triggers run. A browser-only post-OAuth metadata update is too late and can create the wrong profile.
6. Existing dual-profile and mismatched records must be reconciled without deleting or converting accounts automatically.

## Read-only account reconciliation (24 December 2026)
Auth users: 1,334. University profiles: 1,333. External profiles: 7.

| Profile classification | Pathway metadata | Accounts |
| --- | --- | ---: |
| University profile only | University | 618 |
| University profile only | No recognized pathway metadata | 707 |
| University + External profiles | External | 4 |
| University + External profiles | No recognized pathway metadata | 2 |
| External profile only | External | 1 |
| University profile only | External | 2 |
| **Total** |  | **1,334** |

Additional checks:
- Six accounts have both profile rows.
- Two accounts have External metadata but only a University profile.
- Seven External profile accounts currently have a University student ID.
- No Auth account was found without either profile.
- `user_primary_roles` currently has zero rows; `staff_role_applications` has six rows.
- The 709 accounts without recognized pathway metadata must not be bulk-classified based on assumptions. The 707 University-only profile rows are a strong indication of University usage, but any immutable pathway backfill still needs an explicit, reviewed rule and a recoverable audit trail.

## Safety / release gates
- No Auth users, profiles, roles, RLS policies, triggers, or production settings were changed by this branch work.
- No changes have been merged to `main` or deployed to Cloudflare.
- Before release: add trusted immutable pathway assignment in the database; guard pathway metadata updates; fix the student-ID trigger; enforce pathway-specific RLS; reconcile legacy records; complete Google OAuth callback handling; verify redirect allowlists/provider settings; run auth regression tests for University student/staff and External Examinations accounts.
- Keep External Examinations entry points unavailable in production until all blockers above are closed.
