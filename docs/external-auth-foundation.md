# PRIME CBT External Examinations — Authentication Foundation

## Scope

This foundation prepares a second authentication division without replacing or weakening the existing PRIME CAMPUS authentication flow.

- **PRIME CAMPUS** remains the existing university-learning experience.
- **PRIME EXAMS** is the external-examination experience for JAMB/UTME, WAEC, NECO, NABTEB, GCE and other supported examinations.
- The two divisions may share Supabase Auth identity, email verification, password recovery and OAuth infrastructure, but they must have independently validated division profiles, permissions and post-login destinations.

## Existing implementation audit

Repository files inspected:

- `index.html`: public welcome entry; the current Sign In navigation points to `/login.html`.
- `get-started.html`: existing journey into signup and login.
- `signup.html`: multi-step university registration. It currently asks for Student, Lecturer, HOC or AHOC, then institution and academic details for students.
- `login.html`: university sign-in and post-auth routing.
- `auth.html`: shared Supabase OAuth/email-verification callback.
- `tests/auth-session-routing.test.mjs`: regression coverage for OAuth callback routing, legacy external-account protection, university metadata and safe next destinations.

The current university signup writes these user metadata values:

- `prime_experience: university_learning`
- `pathway: institutional_learning`

The current post-auth guard recognizes legacy external accounts through:

- `prime_experience: external_exams`
- `pathway: exam_preparation`

Those legacy accounts are deliberately not routed into the university dashboard. Preserve this protection.

## Division contract

Use explicit, server-validated values. Browser query parameters and local storage may remember a user's selection for navigation, but must never be treated as proof of account division.

| Division | Experience value | Pathway value | Default destination |
|---|---|---|---|
| PRIME CAMPUS | `university_learning` | `institutional_learning` | `home.html` |
| PRIME EXAMS | `external_exams` | `exam_preparation` | External candidate dashboard (route to be introduced in its implementation phase) |

The division must be checked after every successful authentication event, including email/password, email verification, Google OAuth callback, restored sessions and password recovery.

## Registration boundaries

### PRIME CAMPUS

Preserve the existing role choices and university-specific onboarding:

- Student
- Lecturer
- HOC
- AHOC

Do not change institution, college, department, academic-level, staff-application or approval behavior as part of the external-exam work.

### PRIME EXAMS

Create a separate candidate onboarding flow. It must not ask for university-only details such as college, department, matric number or university level.

Initial candidate information should be limited to what is needed to create and personalize an exam-preparation account. Examination interests (JAMB/UTME, WAEC, NECO, NABTEB, GCE and others) should support multiple selections. Candidate profile data must be stored separately from university academic profile data.

## Login and routing safety

1. A division selection is a navigation choice, not an authorization claim.
2. After login, read the authoritative account/profile division and compare it with the requested division.
3. If the user enters through the wrong division, explain which division their account belongs to and provide a safe route to the correct sign-in experience. Do not silently send them to the other dashboard.
4. Never sign out a user merely because they opened the wrong division's login page.
5. Preserve safe same-origin `next` validation and prevent campus accounts from entering external routes.
6. OAuth redirect URLs must preserve the initiating division through the callback without trusting unverified client state.
7. Email verification and password recovery must return to the same division context.
8. Existing university accounts and staff approval workflows must remain unchanged.

## Implementation sequence

1. Authentication foundation and regression baseline (this phase).
2. Two-division selection screen on the authentication entry.
3. PRIME EXAMS candidate registration and profile persistence (dedicated external_exam_profiles table).
4. Division-aware login, OAuth callback and account-mismatch handling.
5. Session restoration, password recovery, logout and security regression tests.
6. Full end-to-end verification before merge and deployment.

## Explicit non-goals for this phase

- Do not create or migrate database tables yet.
- Do not change existing Supabase Auth configuration.
- Do not alter the university registration form or role system.
- Do not route external candidates into the university dashboard.
- Do not deploy an incomplete external registration flow.


## Phase 3 implementation notes

- The dedicated `exam-signup.html` page collects candidate name, email, password, terms acceptance and one or more examination interests.
- Supported registration interests are JAMB/UTME, WAEC, NECO, NABTEB, GCE and Post-UTME.
- Candidate profiles are persisted to the existing `public.external_exam_profiles` table, not `public.profiles`.
- The existing candidate profile table has row-level security enabled with owner-only SELECT, INSERT and UPDATE policies. The authenticated role has the required table privileges.
- Email verification continues through the already configured `/auth.html?mode=login` redirect. The shared callback hands External Exams accounts back to `/exam-signup.html?verified=1`, where the candidate profile is saved after a verified session is available.
- The page does not create a second Auth identity for an email already registered in PRIME CBT, and it does not overwrite a Campus account's metadata.
- User metadata is used only to carry candidate profile information and callback navigation; it must not be used as an authorization source. Authorization remains a server-side/app-metadata and RLS concern.
- Candidate sign-in and dashboard access remain out of scope for this phase and are not advertised as active.
