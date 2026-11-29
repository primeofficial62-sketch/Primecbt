# PRIME-CBT Cloudflare Worker configuration

This file records the runtime bindings required by the Cloudflare Worker. Do not commit secret values here.

## Non-secret Worker variables

Set these under **Cloudflare Dashboard → Workers & Pages → primecbt → Settings → Variables and Secrets**:

| Variable | Purpose |
|---|---|
| `SUPABASE_URL` | PRIME-CBT Supabase project URL |
| `SUPABASE_PUBLISHABLE_KEY` | Public Supabase key used for student-authenticated requests |
| `STORAGE_BUCKET` | Materials Storage bucket name (currently defaults to `materials`) |
| `SITE_URL` | `https://prime-cbt.name.ng` |
| `EMAIL_FROM` | Exact verified Brevo sender; use `PRIME CBT <address>` only after that address is verified in Brevo |
| `GEMINI_MODEL` | Optional preferred Gemini model |
| `QUESTIONS_PER_PDF` | Admin question-generation target (defaults to 100) |
| `GEN_CONCURRENCY` | Admin generation concurrency (defaults to 5) |
| `OCR_CONCURRENCY` | Admin OCR concurrency (defaults to 6) |
| `AI_DAILY_LIMIT` | Study tools daily allowance (defaults to 40) |

## Worker secrets

Set these as encrypted **Secrets**, not plain variables:

- `SUPABASE_SERVICE_ROLE_KEY`
- `ADMIN_SESSION_SECRET` (at least 20 characters; use a strong random value)
- `CRON_SECRET`
- `GEMINI_API_KEY` (or `GOOGLE_API_KEY`) is optional when the Supabase `public.api_keys` Gemini pool is available.
- `BREVO_API_KEY` (only needed for account welcome emails; daily student email is disabled)

If Brevo credentials are absent, the app continues normally and defers the welcome email. It does not mark the email as sent, so a later authenticated ping can retry after the encrypted key and verified sender are configured.\n\n## Deployment credentials

The GitHub Actions deployment workflow uses repository Actions secrets:

- `CLOUDFLARE_API_TOKEN`
- `CLOUDFLARE_ACCOUNT_ID`

These deployment credentials are separate from the Worker runtime secrets above.

## API route audit

The Worker handles all application API endpoints directly: `/api/assistant`, `/api/daily-nudge`, `/api/email`, `/api/explain`, `/api/study-tools`, and `/api/admin`. Unknown `/api/*` paths return a local 404; no request is forwarded to Vercel. The remaining files in `api/` are internal helpers or a browser script, not additional API handlers.

The remaining files in `api/` are not additional application handlers: `_generate.js` is an internal question-generation helper; `extract.js` is a legacy file-extraction helper; `reviews.js` is a standalone admin-panel browser script that calls `/api/admin`, not a server-side API handler. Search results did not find a frontend reference to the reviews script in the current default branch, so do not expose it as an API route or assume it is part of the live student flow. If the admin Reviews panel is still required, move the script to a static asset path and wire it into the panel deliberately before final cutover.

## Schedules and cutover cautions

The Worker declares two Cron Triggers (all times UTC):

- `* * * * *` — processes the admin question-generation queue.
- `0 7 * * *` — creates the daily study-tip notification inside the site; it does not send email.

The question queue is awaited inside the Scheduled invocation. Do not run its 150-second processing loop in an HTTP `waitUntil()` task: HTTP `waitUntil()` is limited to 30 seconds after the response.

**Before deploying these schedules to production:**

1. Verify the existing Supabase pg_cron / pg_net caller for `/api/admin` action `run_jobs`.
2. Disable that existing caller as part of the same cutover in which the Cloudflare one-minute trigger is activated. Do not leave both schedulers active.
3. Daily student email is intentionally disabled. The `/api/email?action=daily` endpoint returns a disabled response and sends nothing, even if an old scheduler calls it.
4. The live Supabase project has an active `prime-question-jobs` pg_cron job calling the old `/api/admin` route every minute. Disable that job only in the same cutover that activates the Cloudflare one-minute trigger. Its current job ID is 8; use `cron.unschedule(8)` or deactivate it with `cron.alter_job` after confirming the Cloudflare Worker is ready. Do not disable it before then, or queued question generation will pause. Its current command contains a hard-coded cron header credential; do not copy it into source control or logs. Use a newly generated `CRON_SECRET` as a Cloudflare Worker Secret at cutover, then retire the old credential.
5. Supabase jobs `notification-emails`, `extract-material-topics`, and `generate-questions` are separate active workflows and must not be disabled as part of the admin queue migration.
6. The Supabase `daily-morning-email` job is already inactive. The `daily-seasonal-greetings` job is a separate active database job.
7. The notification trigger uses `admin_settings.email_skip_types`. The live setting now includes `study`, so daily study-tip notifications remain in the in-site notifications table but are not enqueued for Brevo email. Existing queued study-tip emails were checked; none were pending.
8. Verify whether the daily-nudge endpoint is called by any other external schedule and disable that caller at cutover. The handler is idempotent per UTC day, but duplicate invocations should still be avoided.
9. Configure and verify all Worker runtime variables and secrets before the first production deployment. The email provider key and verified sender are only needed if account welcome emails remain enabled.

The admin job processor checkpoints question counts and job progress so later scheduled invocations can continue unfinished work. Test a full generation run on the actual Cloudflare account and plan before cutover, including CPU limits and PDF/OCR behaviour.

The Worker has no upstream Vercel fallback. Keep `vercel.json` out of the Cloudflare deployment path; remove the legacy file from the repository only after the production smoke tests and scheduler cutover are verified.
