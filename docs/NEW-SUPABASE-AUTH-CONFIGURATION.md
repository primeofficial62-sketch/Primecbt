# New Supabase authentication settings — PRIME CBT

## Required Auth configuration

- Keep the Email provider enabled.
- Set **Confirm email OFF** in the new Supabase project's Authentication settings. This is required so password signup returns an active session without sending signup verification email.
- Do not enable signup confirmation, signup OTP, signup magic links, or any signup resend flow.
- Google OAuth is unchanged. Keep the Google provider, callback URLs, and existing redirect settings as they are.

## Application behavior

- Existing users first use normal email/password sign-in.
- If the new Auth project has no identity for that email, PRIME CBT attempts to create the new Auth identity using the submitted email and password. It proceeds only if Supabase returns a valid session.
- If an identity already exists but the password is wrong, no duplicate identity is created. The user should use the existing Google sign-in or Forgot Password.
- New registrations create their Auth identity with the submitted profile metadata, sign out locally, and return to the Login page.
- No email verification occurs during signup or login.
- Account settings do not initiate email-address changes, because Supabase email changes can trigger their own confirmation messages. The email field is read-only; phone updates remain available.

## Password recovery — Brevo only

- Password recovery is the only email-code flow.
- Keep the existing Supabase SMTP configuration routed through Brevo for password-recovery messages.
- Recovery remains `resetPasswordForEmail` → `verifyOtp({ type: 'recovery' })` → `updateUser({ password })`.
- Do not use Brevo for signup, login, email changes, or any other verification message.

## Release gate

This GitHub branch contains application-code and documentation changes only. It does not change the live Supabase dashboard settings, merge code, or deploy the Worker. Before release, verify that **Confirm email is OFF** in the new Supabase project and that the existing Brevo SMTP configuration remains available for recovery emails only.

Disabling Confirm email does not retroactively confirm users who were already created as unconfirmed. Review the small number of existing identities separately; do not send signup verification emails.
