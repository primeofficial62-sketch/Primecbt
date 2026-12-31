# Admin API D1 migration inventory

Generated from the current `api/admin.js` on branch `migration/admin-panel-d1-foundation`.
This is a dependency inventory, not a claim that every listed resource has been migrated.

## D1 control-plane tables already routed through the typed adapter

- `admin_config`
- `admin_settings`
- `admin_subadmins`
- `admin_subadmin_invites`
- `admin_subadmin_activity`
- `app_flags`
- `premium_unlimited_users`
- `premium_subscription_audit`

These are routed through `api/admin-d1.js` using the Worker `DB` binding.

## Remaining PostgREST resource names

```
quiz_challenge_notification_deliveries
notifications
api_keys
material_processing_cache
material_topics
pdf_question_banks
pdf_question_bank_jobs
material_processing_jobs
past_question_import_jobs
materials
courses
material_index_jobs
course_syllabus_topics
department_courses
learning_topics
question_jobs
questions
question_generation_shard_metrics
question_topics
question_generation_batch_metrics
learning_lessons
pdf_questions
question_job_worker_lock
admin_storage_usage_history
test_results
question_quality_reviews
practice_answer_feedback_attempts
learning_question_drafts
site_settings
profiles
community_news_sync_runs
community_opportunity_sources
community_rejected_items
connect_campus_posts
pro_packages
pro_payments
payment_refunds
payment_webhook_events
referrals
referral_codes
referral_clicks
growth_admin_audit
daily_checkin_reward_awards
premium_usage_events
premium_admin_audit
staff_role_applications
colleges
departments
prime_command_tasks
prime_command_approvals
prime_command_audit
quiz_challenges
quiz_challenge_questions
quiz_challenge_participants
quiz_challenge_attempts
quiz_challenge_announcements
```

## Remaining RPC names

```
admin_storage_usage_snapshot
get_course_topics
question_counts
prime_get_checkin_admin_dashboard
approve_staff_role_application
reject_staff_role_application
notify_pro_waitlist
finalize_quiz_challenge_attempts
```

## Required next implementation phases

1. Map each action's exact selected/inserted/updated columns, filters, sort order, joins and RPC behavior.
2. Reuse existing D1 core tables where their semantics and constraints match; create additive migrations only for genuinely missing structures.
3. Implement typed D1 repositories and explicit action handlers. Do not translate arbitrary PostgREST strings into SQL.
4. Add action-level parity tests, including authorization, empty results, pagination, concurrency and failure cases.
5. Verify critical student, payment, entitlement, premium and question-bank workflows against D1 before any production cutover.

## Safety boundary

- The current live Admin API must remain available until all required operations pass parity checks.
- Never copy student/payment/entitlement records from guesses or fabricate records to satisfy a schema.
- Supabase Auth may remain the identity provider; application/admin data must be stored in D1.
- This branch's current adapter is only the eight control-plane tables above. It does not constitute full Admin Panel migration.
