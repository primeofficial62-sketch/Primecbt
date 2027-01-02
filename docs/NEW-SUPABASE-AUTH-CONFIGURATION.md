# New Supabase authentication settings — PRIME CBT

This document records the required settings for the email/password flow implemented in the authentication pages.

## Email/password provider

- Keep the Email provider enabled.
- Turn **Confirm email OFF** in the new Supabase project's Authentication settings.
- Do not enable signup confirmation, signup OTP, magic-link login, or email-change confirmation as part of the PRIME CBT login flow.
- The application must receive a Supabase session immediately after a successful email/password signup.
- Existing email/password login remains the normal path. If credentials are rejected because the address has no identity in the new project, the login page attempts one Supabase signup using the submitted email/password. It treats the operation as successful only when Supabase returns a session. If an identity already exists, no duplicate account is created and the user receives a normal login error.

## Password recovery — Brevo only

- Keep the existing Brevo SMTP configuration for the new Supabase project.
- The only email-code flow in the application is password recovery: `resetPasswordForEmail` followed by `verifyOtp({ type: 'recovery' })` and `updateUser({ password })`.
- Supabase's configured SMTP transport must deliver this recovery message through Brevo.
- Do not use Brevo for signup, login, or any other verification message.
- Do not add signup resend/verification handlers back into the frontend.

## Google Auth

- Leave the Google provider, OAuth callback URLs, redirect URLs, and existing Google sign-in code unchanged.

## Release gate

The GitHub branch can be tested without changing the live project. Before production release, confirm that **Confirm email is OFF** in the new Supabase project's dashboard and that its existing SMTP configuration still routes password-recovery messages through Brevo. Do not merge or deploy as part of this change.

Disabling Confirm email does not retroactively confirm identities that were already created as unconfirmed. Review the small set of existing identities separately before release; do not send signup verification emails.
