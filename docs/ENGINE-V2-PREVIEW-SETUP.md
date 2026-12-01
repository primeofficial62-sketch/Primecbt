# PRIME CBT Engine 2.0 isolated preview

The feature branch deploys to a separate Worker named `primecbt-engine-v2-preview`.
It does not deploy to the production Worker `primecbt`.

## One-time GitHub Actions setup

In the GitHub repository, open **Settings → Secrets and variables → Actions → New repository secret** and add:

| Secret name | Value |
| --- | --- |
| `CLOUDFLARE_API_TOKEN` | A Cloudflare API token scoped to the PRIME CBT Cloudflare account with permission to edit Workers Scripts. |
| `CLOUDFLARE_ACCOUNT_ID` | The Cloudflare account ID that owns the existing `primecbt` Worker. |
| `PREVIEW_SUPABASE_SERVICE_ROLE_KEY` | The existing Supabase service-role secret used by PRIME CBT. Store it here only as a GitHub secret; never commit or paste it into chat. |
| `PREVIEW_ADMIN_SESSION_SECRET` | A new random secret of at least 40 characters, dedicated to the preview Worker. Do not reuse the production admin session secret. |

The Cloudflare API token should be limited to the one Cloudflare account and Workers Scripts edit permission. Do not use a Global API Key.

## What the workflow does

- Runs the Engine 2.0 regression tests before deployment.
- Deploys only with Wrangler's `--env preview` target.
- Uses the separate Worker name `primecbt-engine-v2-preview`.
- Does not configure cron triggers on the preview Worker.
- Sets `PRIME_CBT_PREVIEW_READ_ONLY=true`.
- Blocks non-admin API routes and blocks every admin action except login, logout, and `qgen_v2_dry_run`.
- Does not change the production Worker, its secrets, or the live question bank.

After the four GitHub Actions secrets are saved, the next push to `feat/prime-cbt-question-engine-v2` (or a manual run of **PRIME CBT Engine 2.0 preview deploy**) will test and deploy the preview Worker. GitHub Actions will show the deployment URL in the Wrangler step logs.

## Running the real PDF pilot

Open the preview Worker URL, sign into the admin panel, and call the `qgen_v2_dry_run` action for the selected course/material IDs. The pilot extracts the actual stored PDF, calls the configured Gemini key manager, runs both review stages, and returns the report in memory. It does not save questions or generation records.
