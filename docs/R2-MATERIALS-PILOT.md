# PRIME CBT — Cloudflare R2 materials pilot

## Scope and safety

This pilot copies the existing Supabase `materials` Storage bucket to a **new, private** Cloudflare R2 bucket. It does not change the live application, database rows, Auth, Edge Functions, Cloudflare Worker routes, or any student-facing file URLs.

Current source inventory (read-only audit, 4 Dec 2026):
- Supabase project: `xuofkjjhupgmrphzgyun`
- Source bucket: `materials`
- Objects: 840
- Stored bytes reported by Storage metadata: 1,431,310,733 (about 1.43 GB)
- Existing `avatars` bucket is intentionally excluded.

The pilot is non-destructive. The source bucket remains authoritative. **Do not delete source files or update `materials.file_url` during this pilot.**

## 1. Create the destination bucket

In Cloudflare Dashboard → Storage & databases → R2:
1. Create a bucket named `primecbt-materials-pilot`.
2. Keep it private. Do not enable public access or attach a public custom domain yet.
3. Create an R2 API token with Object Read & Write permission, scoped only to this bucket.
4. Keep the Access Key ID and Secret Access Key private. Do not paste either into chat, GitHub, or this repository.

Cloudflare R2 S3 endpoint format:
`https://<CLOUDFLARE_ACCOUNT_ID>.r2.cloudflarestorage.com`

## 2. Enable Supabase's S3 protocol

In the University Supabase project → Storage → Configuration → S3:
1. Enable the S3 protocol if it is not already enabled.
2. Generate an S3 access key pair for server-side migration use.
3. Copy the endpoint and region shown in the dashboard.

Important: Supabase-generated S3 access keys grant broad Storage access and bypass Storage RLS. Keep them on your own machine only, restrict access to the migration session, and revoke them after the pilot. Never expose them in the browser or Worker.

For this project, the direct-host endpoint is expected to be:
`https://xuofkjjhupgmrphzgyun.storage.supabase.co/storage/v1/s3`

Use the exact region shown in the Supabase S3 settings (the project region is `eu-west-1`).

## 3. Configure rclone locally

Install rclone 1.59 or later. Run `rclone config` and create two S3 remotes.

### Supabase remote

- Name: `supabase`
- Storage: `s3`
- Provider: `Other`
- Access Key ID / Secret: generated in the Supabase Storage S3 settings
- Region: the region shown in Supabase S3 settings (expected `eu-west-1`)
- Endpoint: `https://xuofkjjhupgmrphzgyun.storage.supabase.co/storage/v1/s3`
- Location constraint: same region as above
- ACL: leave unset / private
- Advanced options: defaults unless rclone requires otherwise

### R2 remote

- Name: `r2`
- Storage: `s3`
- Provider: `Cloudflare`
- Access Key ID / Secret: generated for the `primecbt-materials-pilot` bucket
- Region: `auto`
- Endpoint: `https://<CLOUDFLARE_ACCOUNT_ID>.r2.cloudflarestorage.com`
- ACL: private

Keep the rclone config file private. On macOS/Linux, ensure it is readable only by your user (for example, `chmod 600 "$(rclone config file | tail -n 1)"`).

## 4. Dry-run first

From the repository root:

```bash
bash scripts/r2-materials-pilot.sh --dry-run
```

Review the output. It should show source `supabase:materials` and destination `r2:primecbt-materials-pilot`. It must not include the `avatars` bucket.

## 5. Copy only after reviewing the dry-run

```bash
CONFIRM_R2_COPY=YES bash scripts/r2-materials-pilot.sh --copy
```

The script copies objects and metadata without deleting or modifying source objects. It does not write to the database.

## 6. Verify copied files

```bash
bash scripts/r2-materials-pilot.sh --verify
```

The verification downloads and compares object content where needed, so it can take time. A successful result must report no missing or differing objects.

Also compare object counts and total bytes in both dashboards. Expected source baseline: 840 objects and approximately 1.43 GB. If the source changes during the copy, rerun the copy and verification until the destination is caught up.

## 7. Stop point — no production cutover in this pilot

After verification, leave the R2 bucket private and keep the app on Supabase Storage. The next implementation stage requires a separate reviewed change to:
- introduce a Worker R2 binding and authenticated upload/download routes;
- preserve current admin upload permissions and student access rules;
- update PDF reader, materials listing, AI tutor, PDF conversion, and admin upload flows;
- test range requests, content types, large uploads, caching, and authorization;
- only then decide how to switch individual material URLs.

Do not point `materials.file_url` at R2 until the Worker access layer and the end-to-end tests are ready. Do not delete the Supabase source bucket as part of this pilot.

## Rollback

There is no application cutover in this stage. If the copy fails, stop the script and investigate; the source bucket and app remain unchanged. The destination pilot bucket can be emptied or removed later through Cloudflare after confirming it contains only the copied test objects.
