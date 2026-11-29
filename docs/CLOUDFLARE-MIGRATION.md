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
| `EMAIL_FROM` | Verified Resend sender, e.g. the exact sender configured in Resend |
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
- `GEMINI_API_KEY` (or `GOOGLE_API_KEY`)
- `RESEND_API_KEY`

## Deployment credentials

The GitHub Actions deployment workflow uses repository Actions secrets:

- `CLOUDFLARE_API_TOKEN`
- `CLOUDFLARE_ACCOUNT_ID`

These deployment credentials are separate from the Worker runtime secrets above.

## Schedule and cutover cautions

- The Cloudflare email trigger is declared as `0 6 * * *` UTC in `wrangler.jsonc`; it only becomes active when that Worker configuration is deployed.
- Do not activate the Cloudflare email schedule while the Vercel schedule is still active. Coordinate the cutover to prevent duplicate emails.
- The daily-nudge schedule is not declared yet. Verify its existing database/Vercel trigger before adding a Cloudflare schedule.
- The admin question-generation queue has an existing Supabase scheduled caller. Preserve its cadence and `CRON_SECRET` contract; do not add a second scheduler.
- Do not delete `vercel.json` or remove the Worker upstream fallback until every API endpoint and scheduled task has passed production smoke tests.
