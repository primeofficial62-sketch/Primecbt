# Admin API D1 cutover dependency audit

Generated from the current `api/admin.js` source. This is the gate for replacing its PostgREST data layer.

## Current finding

The Admin API references 64 distinct `/rest/v1/*` resources (including the RPC namespace). Only 14 have direct table-name counterparts in the current D1 schema after the Admin control-plane migration. The remaining resources are not interchangeable with the core D1 tables: they require explicit column mapping, indexes, constraints, data-shape conversion, and action-level tests.

A global `SUPABASE_URL` change or a generic PostgREST-to-SQL string rewrite would break Admin Panel actions. The Admin API also uses Supabase Auth Admin endpoints to resolve identities; that identity lookup must remain on the new Auth-only Supabase project and must not use Supabase PostgREST for application data.

## Resources already represented by D1 tables

- `admin_config`
- `admin_settings`
- `admin_subadmin_activity`
- `admin_subadmin_invites`
- `admin_subadmins`
- `courses`
- `departments`
- `materials`
- `notifications`
- `premium_subscription_audit`
- `premium_unlimited_users`
- `referral_clicks`
- `referral_codes`
- `referrals`

These names alone do not establish schema compatibility. Each operation still needs field-by-field verification against the D1 schema.

## Resources still requiring an explicit D1 mapping/schema

- `admin_storage_usage_history`
- `api_keys`
- `colleges`
- `community_news_sync_runs`
- `community_opportunity_sources`
- `community_rejected_items`
- `connect_campus_posts`
- `course_syllabus_topics`
- `daily_checkin_reward_awards`
- `department_courses`
- `growth_admin_audit`
- `learning_lessons`
- `learning_question_drafts`
- `learning_topics`
- `material_index_jobs`
- `material_processing_cache`
- `material_processing_jobs`
- `material_topics`
- `past_question_import_jobs`
- `payment_refunds`
- `payment_webhook_events`
- `pdf_question_bank_jobs`
- `pdf_question_banks`
- `pdf_questions`
- `practice_answer_feedback_attempts`
- `premium_admin_audit`
- `premium_usage_events`
- `prime_command_approvals`
- `prime_command_audit`
- `prime_command_tasks`
- `pro_packages`
- `pro_payments`
- `profiles`
- `question_generation_batch_metrics`
- `question_generation_shard_metrics`
- `question_job_worker_lock`
- `question_jobs`
- `question_quality_reviews`
- `question_topics`
- `questions`
- `quiz_challenge_announcements`
- `quiz_challenge_attempts`
- `quiz_challenge_notification_deliveries`
- `quiz_challenge_participants`
- `quiz_challenge_questions`
- `quiz_challenges`
- `site_settings`
- `staff_role_applications`
- `test_results`

## RPCs still requiring D1 implementations

- `admin_storage_usage_snapshot`
- `approve_staff_role_application`
- `finalize_quiz_challenge_attempts`
- `get_course_topics`
- `notify_pro_waitlist`
- `prime_get_checkin_admin_dashboard`
- `question_counts`
- `reject_staff_role_application`

## Cutover rules

1. Keep Supabase Auth Admin identity lookups on the new Auth-only project; do not point PostgREST calls at that project.
2. Move each resource to a typed D1 repository function; do not implement a permissive arbitrary-SQL or arbitrary-table API.
3. Preserve existing action names, response shapes, authorization checks, sub-admin permissions, and audit writes.
4. Add contract tests for read, insert, update, delete, filtering, ordering, pagination, and conflict handling where each action uses them.
5. Preserve student, payment, entitlement, exam, question-bank and audit history. No fabricated backfill is allowed where the old database is unavailable.
6. Keep the current Admin API data path active until all action groups pass tests against D1 and a deployment verification confirms PIN login and critical Admin Panel workflows.
7. The D1 PIN row must be provisioned through a server-only one-time setup flow. Never commit the PIN or its hash.

This audit is a migration inventory, not a production cutover. The old Admin API connection must not be removed until all dependencies above are implemented and verified.
