# Supabase Auth-only boundary and D1 cutover

## Target ownership

- Supabase Auth is the sole identity authority: user IDs, password/Google sign-in, six-digit email OTP, recovery, sessions and authentication security.
- Cloudflare D1 is the sole application authority: student profiles, academic relationships, course selections/registrations, plans, payments, subscriptions, entitlements, admin settings/roles, referrals, community, notifications, learning progress and audit records.
- Turso owns academic catalogue content, topics/subtopics, question banks and question sets.
- Durable Objects owns only live CBT session state.
- R2 owns actual files and PDFs.

## Current new-Supabase public schema inspection (2 January 2027)

The active new project has six public tables. RLS is enabled on all inspected tables. The exact row counts are:

| Table | Rows |
|---|---:|
| profiles | 84 |
| pro_packages | 2 |
| admin_settings | 3 |
| pro_payments | 0 |
| pro_subscriptions | 0 |
| payment_webhook_events | 0 |

The current policies are restricted read policies (for example, owner-scoped profile/payment reads and active package reads). A security hardening change has now revoked all direct INSERT/UPDATE/DELETE/TRUNCATE/REFERENCES/TRIGGER privileges from anon/authenticated roles and retained authenticated SELECT only for the temporary read-only UI. The webhook-event table is inaccessible to anon/authenticated. Default privileges now revoke access to future public tables. The public schema name does not mean the rows are anonymously readable. These tables still violate the target single-owner architecture and must be removed after D1 cutover.

## D1 readiness

D1 already has the core operational tables for `student_profiles`, `subscriptions`, `payment_transactions`, `payment_verifications`, `premium_entitlements`, `pro_packages` and `admin_settings`.

Migration `0038_paystack_operational_lifecycle.sql` adds D1-owned webhook idempotency, refund and receipt-delivery tables.

## Remaining cutover work — do not drop Supabase tables yet

1. Move Paystack initialize/verify/webhook/refund/receipt flows to authenticated Worker endpoints backed by D1.
2. Move admin package, payment, subscription and application-setting reads/writes to D1.
3. Move student profile reads/writes fully to D1; Supabase remains the source of the auth user ID and verified email.
4. Replace the remaining browser calls to Supabase public tables and Supabase Edge Functions with Worker APIs.
5. Prepare a one-time, idempotent migration of the 84 profile rows, two package rows and three settings rows into D1, reconciling existing D1 records before inserting anything.
6. Verify no runtime code references Supabase `/rest/v1` or the public data tables.
7. Only then remove the six public tables and their related Edge Functions/secrets that are no longer needed.

## Explicit safety decisions

- Keep Google sign-in and the six-digit email OTP.
- Do not treat leaked-password protection as a blocker on the current Free plan.
- Do not change OTP length.
- Do not delete the 84 profiles or package/settings rows before D1 reconciliation.
- Do not apply D1 migrations, change Supabase schema, merge, or deploy while the user has asked to keep the work in staging.
- Never access the retired Supabase project.
