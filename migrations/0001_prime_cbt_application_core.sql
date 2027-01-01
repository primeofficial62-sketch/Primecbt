-- PRIME CBT D1 application database foundation.
-- Supabase Auth remains the identity provider. auth_user_id values are Supabase Auth
-- subject UUIDs; this migration deliberately creates no credentials or auth tables.
-- Monetary values are stored in the smallest currency unit (for NGN, kobo).
CREATE TABLE IF NOT EXISTS institutions (id TEXT PRIMARY KEY, name TEXT NOT NULL, slug TEXT NOT NULL UNIQUE, status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active','inactive')), created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')), updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')));
CREATE TABLE IF NOT EXISTS faculties (id TEXT PRIMARY KEY, institution_id TEXT NOT NULL REFERENCES institutions(id) ON DELETE RESTRICT, name TEXT NOT NULL, slug TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')), updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')), UNIQUE(institution_id,slug), UNIQUE(id,institution_id));
CREATE TABLE IF NOT EXISTS departments (id TEXT PRIMARY KEY, institution_id TEXT NOT NULL REFERENCES institutions(id) ON DELETE RESTRICT, faculty_id TEXT REFERENCES faculties(id) ON DELETE RESTRICT, name TEXT NOT NULL, slug TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')), updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')), UNIQUE(institution_id,slug));
CREATE TABLE IF NOT EXISTS programmes (id TEXT PRIMARY KEY, institution_id TEXT NOT NULL REFERENCES institutions(id) ON DELETE RESTRICT, department_id TEXT NOT NULL REFERENCES departments(id) ON DELETE RESTRICT, name TEXT NOT NULL, award TEXT, slug TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active','inactive')), created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')), updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')), UNIQUE(institution_id,slug));
CREATE TABLE IF NOT EXISTS academic_levels (id TEXT PRIMARY KEY, institution_id TEXT NOT NULL REFERENCES institutions(id) ON DELETE RESTRICT, name TEXT NOT NULL, sort_order INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')), UNIQUE(institution_id,name));
CREATE TABLE IF NOT EXISTS student_profiles (auth_user_id TEXT PRIMARY KEY, institution_id TEXT REFERENCES institutions(id) ON DELETE RESTRICT, faculty_id TEXT REFERENCES faculties(id) ON DELETE RESTRICT, department_id TEXT REFERENCES departments(id) ON DELETE RESTRICT, programme_id TEXT REFERENCES programmes(id) ON DELETE RESTRICT, academic_level_id TEXT REFERENCES academic_levels(id) ON DELETE RESTRICT, matriculation_number TEXT, display_name TEXT, phone_number TEXT,\n  semester TEXT, avatar_url TEXT, verification_status TEXT NOT NULL DEFAULT 'unverified' CHECK(verification_status IN ('unverified','pending','verified','rejected')), profile_status TEXT NOT NULL DEFAULT 'active' CHECK(profile_status IN ('active','suspended','deleted')), metadata_json TEXT NOT NULL DEFAULT '{}' CHECK(json_valid(metadata_json)), created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')), updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')), deleted_at TEXT);
CREATE UNIQUE INDEX IF NOT EXISTS student_profiles_matriculation_unique ON student_profiles(institution_id,matriculation_number) WHERE matriculation_number IS NOT NULL AND deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS student_profiles_department_idx ON student_profiles(department_id,academic_level_id);
CREATE TABLE IF NOT EXISTS courses (id TEXT PRIMARY KEY, institution_id TEXT REFERENCES institutions(id) ON DELETE RESTRICT, department_id TEXT REFERENCES departments(id) ON DELETE RESTRICT, course_code TEXT NOT NULL, title TEXT NOT NULL, credit_units INTEGER CHECK(credit_units IS NULL OR credit_units>=0), description TEXT, status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active','inactive','archived')), metadata_json TEXT NOT NULL DEFAULT '{}' CHECK(json_valid(metadata_json)), created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')), updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')), UNIQUE(institution_id,course_code));
CREATE INDEX IF NOT EXISTS courses_department_status_idx ON courses(department_id,status);
CREATE TABLE IF NOT EXISTS student_course_selections (id TEXT PRIMARY KEY, auth_user_id TEXT NOT NULL REFERENCES student_profiles(auth_user_id) ON DELETE RESTRICT, course_id TEXT NOT NULL REFERENCES courses(id) ON DELETE RESTRICT, selected_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')), UNIQUE(auth_user_id,course_id));
CREATE INDEX IF NOT EXISTS student_course_selections_course_idx ON student_course_selections(course_id);
CREATE TABLE IF NOT EXISTS student_enrollments (id TEXT PRIMARY KEY, auth_user_id TEXT NOT NULL REFERENCES student_profiles(auth_user_id) ON DELETE RESTRICT, institution_id TEXT REFERENCES institutions(id) ON DELETE RESTRICT, programme_id TEXT REFERENCES programmes(id) ON DELETE RESTRICT, academic_level_id TEXT REFERENCES academic_levels(id) ON DELETE RESTRICT, academic_session TEXT, status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active','completed','withdrawn','suspended')), enrolled_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')), ended_at TEXT, metadata_json TEXT NOT NULL DEFAULT '{}' CHECK(json_valid(metadata_json)));
CREATE INDEX IF NOT EXISTS student_enrollments_owner_idx ON student_enrollments(auth_user_id,status);
CREATE TABLE IF NOT EXISTS course_registrations (id TEXT PRIMARY KEY, auth_user_id TEXT NOT NULL REFERENCES student_profiles(auth_user_id) ON DELETE RESTRICT, course_id TEXT NOT NULL REFERENCES courses(id) ON DELETE RESTRICT, academic_session TEXT NOT NULL, semester TEXT NOT NULL DEFAULT '', status TEXT NOT NULL DEFAULT 'registered' CHECK(status IN ('registered','dropped','completed')), registered_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')), UNIQUE(auth_user_id,course_id,academic_session,semester));
CREATE INDEX IF NOT EXISTS course_registrations_owner_idx ON course_registrations(auth_user_id,academic_session);
CREATE TABLE IF NOT EXISTS subscriptions (id TEXT PRIMARY KEY, auth_user_id TEXT NOT NULL REFERENCES student_profiles(auth_user_id) ON DELETE RESTRICT, plan_code TEXT NOT NULL CHECK(plan_code IN ('basic','pro','elite')), status TEXT NOT NULL CHECK(status IN ('pending','active','expired','cancelled','past_due','revoked')), starts_at TEXT, ends_at TEXT, source TEXT NOT NULL DEFAULT 'system', external_reference TEXT, created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')), updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')), metadata_json TEXT NOT NULL DEFAULT '{}' CHECK(json_valid(metadata_json)));
CREATE INDEX IF NOT EXISTS subscriptions_owner_status_idx ON subscriptions(auth_user_id,status,ends_at);
CREATE TABLE IF NOT EXISTS payment_transactions (id TEXT PRIMARY KEY, auth_user_id TEXT NOT NULL REFERENCES student_profiles(auth_user_id) ON DELETE RESTRICT, subscription_id TEXT REFERENCES subscriptions(id) ON DELETE RESTRICT, provider TEXT NOT NULL, provider_reference TEXT NOT NULL, amount_minor INTEGER NOT NULL CHECK(amount_minor>=0), currency TEXT NOT NULL DEFAULT 'NGN', status TEXT NOT NULL CHECK(status IN ('initiated','pending','successful','failed','reversed','refunded','disputed')), purpose TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')), updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')), metadata_json TEXT NOT NULL DEFAULT '{}' CHECK(json_valid(metadata_json)), UNIQUE(provider,provider_reference));
CREATE INDEX IF NOT EXISTS payment_transactions_owner_idx ON payment_transactions(auth_user_id,created_at DESC);
CREATE INDEX IF NOT EXISTS payment_transactions_status_idx ON payment_transactions(status,created_at);
CREATE TABLE IF NOT EXISTS payment_verifications (id TEXT PRIMARY KEY, transaction_id TEXT NOT NULL REFERENCES payment_transactions(id) ON DELETE RESTRICT, verification_source TEXT NOT NULL, verification_status TEXT NOT NULL CHECK(verification_status IN ('pending','verified','rejected','error')), verified_amount_minor INTEGER, verified_currency TEXT, provider_payload_json TEXT CHECK(provider_payload_json IS NULL OR json_valid(provider_payload_json)), verified_at TEXT, created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')));
CREATE INDEX IF NOT EXISTS payment_verifications_transaction_idx ON payment_verifications(transaction_id,created_at DESC);
CREATE TABLE IF NOT EXISTS premium_entitlements (id TEXT PRIMARY KEY, auth_user_id TEXT NOT NULL REFERENCES student_profiles(auth_user_id) ON DELETE RESTRICT, entitlement_key TEXT NOT NULL, source_type TEXT NOT NULL, source_id TEXT, status TEXT NOT NULL CHECK(status IN ('active','inactive','revoked','expired')), starts_at TEXT, ends_at TEXT, created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')), updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')), metadata_json TEXT NOT NULL DEFAULT '{}' CHECK(json_valid(metadata_json)));
CREATE INDEX IF NOT EXISTS premium_entitlements_owner_key_idx ON premium_entitlements(auth_user_id,entitlement_key,status,ends_at);
CREATE TABLE IF NOT EXISTS admin_accounts (auth_user_id TEXT PRIMARY KEY, status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active','suspended','revoked')), granted_by TEXT, created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')), updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')));
CREATE TABLE IF NOT EXISTS admin_roles (id TEXT PRIMARY KEY, role_key TEXT NOT NULL UNIQUE, label TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')));
CREATE TABLE IF NOT EXISTS admin_permissions (id TEXT PRIMARY KEY, permission_key TEXT NOT NULL UNIQUE, description TEXT);
CREATE TABLE IF NOT EXISTS admin_account_roles (auth_user_id TEXT NOT NULL REFERENCES admin_accounts(auth_user_id) ON DELETE RESTRICT, role_id TEXT NOT NULL REFERENCES admin_roles(id) ON DELETE RESTRICT, granted_by TEXT, granted_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')), PRIMARY KEY(auth_user_id,role_id));
CREATE TABLE IF NOT EXISTS admin_role_permissions (role_id TEXT NOT NULL REFERENCES admin_roles(id) ON DELETE RESTRICT, permission_id TEXT NOT NULL REFERENCES admin_permissions(id) ON DELETE RESTRICT, PRIMARY KEY(role_id,permission_id));
CREATE TABLE IF NOT EXISTS referral_codes (id TEXT PRIMARY KEY, owner_auth_user_id TEXT NOT NULL REFERENCES student_profiles(auth_user_id) ON DELETE RESTRICT, code TEXT NOT NULL UNIQUE, status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active','disabled')), created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')));
CREATE TABLE IF NOT EXISTS referrals (id TEXT PRIMARY KEY, referral_code_id TEXT NOT NULL REFERENCES referral_codes(id) ON DELETE RESTRICT, referrer_auth_user_id TEXT NOT NULL REFERENCES student_profiles(auth_user_id) ON DELETE RESTRICT, referred_auth_user_id TEXT REFERENCES student_profiles(auth_user_id) ON DELETE RESTRICT, status TEXT NOT NULL DEFAULT 'clicked' CHECK(status IN ('clicked','registered','converted','rejected')), registered_at TEXT, converted_at TEXT, created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')), CHECK(referred_auth_user_id IS NULL OR referred_auth_user_id<>referrer_auth_user_id));
CREATE UNIQUE INDEX IF NOT EXISTS referrals_referred_unique ON referrals(referred_auth_user_id) WHERE referred_auth_user_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS referrals_referrer_idx ON referrals(referrer_auth_user_id,status);
CREATE TABLE IF NOT EXISTS community_posts (id TEXT PRIMARY KEY, author_auth_user_id TEXT NOT NULL REFERENCES student_profiles(auth_user_id) ON DELETE RESTRICT, category TEXT NOT NULL, title TEXT, body TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'published' CHECK(status IN ('draft','published','hidden','removed')), created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')), updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')), deleted_at TEXT, metadata_json TEXT NOT NULL DEFAULT '{}' CHECK(json_valid(metadata_json)));
CREATE INDEX IF NOT EXISTS community_posts_feed_idx ON community_posts(status,created_at DESC);
CREATE INDEX IF NOT EXISTS community_posts_author_idx ON community_posts(author_auth_user_id,created_at DESC);
CREATE TABLE IF NOT EXISTS community_comments (id TEXT PRIMARY KEY, post_id TEXT NOT NULL REFERENCES community_posts(id) ON DELETE RESTRICT, author_auth_user_id TEXT NOT NULL REFERENCES student_profiles(auth_user_id) ON DELETE RESTRICT, parent_comment_id TEXT REFERENCES community_comments(id) ON DELETE RESTRICT, body TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'published' CHECK(status IN ('published','hidden','removed')), created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')), updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')), deleted_at TEXT);
CREATE INDEX IF NOT EXISTS community_comments_post_idx ON community_comments(post_id,created_at);
CREATE TABLE IF NOT EXISTS community_connections (requester_auth_user_id TEXT NOT NULL REFERENCES student_profiles(auth_user_id) ON DELETE RESTRICT, recipient_auth_user_id TEXT NOT NULL REFERENCES student_profiles(auth_user_id) ON DELETE RESTRICT, status TEXT NOT NULL CHECK(status IN ('pending','accepted','blocked','declined')), created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')), updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')), PRIMARY KEY(requester_auth_user_id,recipient_auth_user_id), CHECK(requester_auth_user_id<>recipient_auth_user_id));
CREATE INDEX IF NOT EXISTS community_connections_recipient_idx ON community_connections(recipient_auth_user_id,status);
CREATE TABLE IF NOT EXISTS notifications (id TEXT PRIMARY KEY, recipient_auth_user_id TEXT NOT NULL REFERENCES student_profiles(auth_user_id) ON DELETE RESTRICT, notification_type TEXT NOT NULL, title TEXT, body TEXT, read_at TEXT, created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')), metadata_json TEXT NOT NULL DEFAULT '{}' CHECK(json_valid(metadata_json)));
CREATE INDEX IF NOT EXISTS notifications_inbox_idx ON notifications(recipient_auth_user_id,read_at,created_at DESC);
CREATE TABLE IF NOT EXISTS study_plans (id TEXT PRIMARY KEY, auth_user_id TEXT NOT NULL REFERENCES student_profiles(auth_user_id) ON DELETE RESTRICT, title TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active','completed','archived')), starts_on TEXT, ends_on TEXT, created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')), updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')), metadata_json TEXT NOT NULL DEFAULT '{}' CHECK(json_valid(metadata_json)));
CREATE INDEX IF NOT EXISTS study_plans_owner_idx ON study_plans(auth_user_id,status,updated_at DESC);
CREATE TABLE IF NOT EXISTS study_plan_items (id TEXT PRIMARY KEY, study_plan_id TEXT NOT NULL REFERENCES study_plans(id) ON DELETE RESTRICT, title TEXT NOT NULL, scheduled_for TEXT, completed_at TEXT, sort_order INTEGER NOT NULL DEFAULT 0, metadata_json TEXT NOT NULL DEFAULT '{}' CHECK(json_valid(metadata_json)));
CREATE INDEX IF NOT EXISTS study_plan_items_plan_idx ON study_plan_items(study_plan_id,scheduled_for,sort_order);
CREATE TABLE IF NOT EXISTS learning_progress (id TEXT PRIMARY KEY, auth_user_id TEXT NOT NULL REFERENCES student_profiles(auth_user_id) ON DELETE RESTRICT, course_id TEXT REFERENCES courses(id) ON DELETE RESTRICT, progress_key TEXT NOT NULL, progress_value REAL, completed_at TEXT, updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')), metadata_json TEXT NOT NULL DEFAULT '{}' CHECK(json_valid(metadata_json)), UNIQUE(auth_user_id,progress_key));
CREATE INDEX IF NOT EXISTS learning_progress_course_idx ON learning_progress(auth_user_id,course_id);
CREATE TABLE IF NOT EXISTS app_settings (setting_key TEXT PRIMARY KEY, setting_value_json TEXT NOT NULL CHECK(json_valid(setting_value_json)), updated_by TEXT, updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')));
CREATE TABLE IF NOT EXISTS audit_logs (id TEXT PRIMARY KEY, actor_auth_user_id TEXT, action TEXT NOT NULL, resource_type TEXT NOT NULL, resource_id TEXT, outcome TEXT NOT NULL DEFAULT 'success' CHECK(outcome IN ('success','denied','failed')), request_id TEXT, details_json TEXT NOT NULL DEFAULT '{}' CHECK(json_valid(details_json)), created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')));
CREATE INDEX IF NOT EXISTS audit_logs_resource_idx ON audit_logs(resource_type,resource_id,created_at DESC);
CREATE INDEX IF NOT EXISTS audit_logs_actor_idx ON audit_logs(actor_auth_user_id,created_at DESC);

-- Learning content catalogue and durable exam records. Binary PDFs remain in R2;
-- materials stores object metadata and the R2 key, not the file bytes.
CREATE TABLE IF NOT EXISTS course_topics (
  id TEXT PRIMARY KEY,
  course_id TEXT NOT NULL REFERENCES courses(id) ON DELETE RESTRICT,
  title TEXT NOT NULL,
  description TEXT,
  sort_order INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'published' CHECK(status IN ('draft','published','archived')),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  UNIQUE(course_id,title)
);
CREATE INDEX IF NOT EXISTS course_topics_course_idx ON course_topics(course_id,status,sort_order);

CREATE TABLE IF NOT EXISTS materials (
  id TEXT PRIMARY KEY,
  course_id TEXT NOT NULL REFERENCES courses(id) ON DELETE RESTRICT,
  topic_id TEXT REFERENCES course_topics(id) ON DELETE RESTRICT,
  title TEXT NOT NULL,
  material_type TEXT NOT NULL CHECK(material_type IN ('pdf','document','video','link','other')),
  storage_provider TEXT NOT NULL DEFAULT 'r2',
  storage_key TEXT,
  source_url TEXT,
  status TEXT NOT NULL DEFAULT 'published' CHECK(status IN ('draft','published','archived','processing','failed')),
  uploaded_by_auth_user_id TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  metadata_json TEXT NOT NULL DEFAULT '{}' CHECK(json_valid(metadata_json))
);
CREATE INDEX IF NOT EXISTS materials_course_status_idx ON materials(course_id,status,created_at DESC);
CREATE INDEX IF NOT EXISTS materials_topic_idx ON materials(topic_id,status);

CREATE TABLE IF NOT EXISTS question_bank (
  id TEXT PRIMARY KEY,
  course_id TEXT NOT NULL REFERENCES courses(id) ON DELETE RESTRICT,
  topic_id TEXT REFERENCES course_topics(id) ON DELETE RESTRICT,
  material_id TEXT REFERENCES materials(id) ON DELETE RESTRICT,
  question_text TEXT NOT NULL,
  question_type TEXT NOT NULL DEFAULT 'multiple_choice' CHECK(question_type IN ('multiple_choice','true_false','short_answer')),
  options_json TEXT NOT NULL DEFAULT '[]' CHECK(json_valid(options_json)),
  answer_key TEXT,
  explanation TEXT,
  status TEXT NOT NULL DEFAULT 'published' CHECK(status IN ('draft','published','archived','review')),
  source_type TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  metadata_json TEXT NOT NULL DEFAULT '{}' CHECK(json_valid(metadata_json))
);
CREATE INDEX IF NOT EXISTS question_bank_course_status_idx ON question_bank(course_id,status);
CREATE INDEX IF NOT EXISTS question_bank_topic_status_idx ON question_bank(topic_id,status);
CREATE INDEX IF NOT EXISTS question_bank_material_idx ON question_bank(material_id);

CREATE TABLE IF NOT EXISTS exam_attempts (
  id TEXT PRIMARY KEY,
  auth_user_id TEXT NOT NULL REFERENCES student_profiles(auth_user_id) ON DELETE RESTRICT,
  course_id TEXT NOT NULL REFERENCES courses(id) ON DELETE RESTRICT,
  exam_type TEXT NOT NULL CHECK(exam_type IN ('practice','mock','quiz','challenge')),
  status TEXT NOT NULL DEFAULT 'in_progress' CHECK(status IN ('in_progress','submitted','graded','abandoned')),
  question_order_json TEXT NOT NULL DEFAULT '[]' CHECK(json_valid(question_order_json)),
  score REAL,
  total_questions INTEGER NOT NULL DEFAULT 0 CHECK(total_questions>=0),
  correct_count INTEGER NOT NULL DEFAULT 0 CHECK(correct_count>=0),
  started_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  submitted_at TEXT,
  graded_at TEXT,
  result_snapshot_json TEXT NOT NULL DEFAULT '{}' CHECK(json_valid(result_snapshot_json))
);
CREATE INDEX IF NOT EXISTS exam_attempts_owner_idx ON exam_attempts(auth_user_id,started_at DESC);
CREATE INDEX IF NOT EXISTS exam_attempts_course_idx ON exam_attempts(course_id,status,started_at DESC);

CREATE TABLE IF NOT EXISTS exam_answers (
  id TEXT PRIMARY KEY,
  attempt_id TEXT NOT NULL REFERENCES exam_attempts(id) ON DELETE RESTRICT,
  question_id TEXT NOT NULL REFERENCES question_bank(id) ON DELETE RESTRICT,
  selected_answer TEXT,
  is_correct INTEGER CHECK(is_correct IS NULL OR is_correct IN (0,1)),
  answered_at TEXT,
  explanation_snapshot TEXT,
  UNIQUE(attempt_id,question_id)
);
CREATE INDEX IF NOT EXISTS exam_answers_attempt_idx ON exam_answers(attempt_id);

CREATE TABLE IF NOT EXISTS ai_usage_reservations (
  id TEXT PRIMARY KEY,
  auth_user_id TEXT NOT NULL REFERENCES student_profiles(auth_user_id) ON DELETE RESTRICT,
  feature_key TEXT NOT NULL,
  status TEXT NOT NULL CHECK(status IN ('reserved','succeeded','refunded','expired')),
  period_key TEXT NOT NULL,
  expires_at TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  settled_at TEXT,
  metadata_json TEXT NOT NULL DEFAULT '{}' CHECK(json_valid(metadata_json)),
  UNIQUE(auth_user_id,id)
);
CREATE INDEX IF NOT EXISTS ai_usage_reservations_owner_period_idx ON ai_usage_reservations(auth_user_id,feature_key,period_key,status);

CREATE TABLE IF NOT EXISTS ai_usage_events (
  id TEXT PRIMARY KEY,
  reservation_id TEXT REFERENCES ai_usage_reservations(id) ON DELETE RESTRICT,
  auth_user_id TEXT NOT NULL REFERENCES student_profiles(auth_user_id) ON DELETE RESTRICT,
  feature_key TEXT NOT NULL,
  outcome TEXT NOT NULL CHECK(outcome IN ('success','failed','refunded')),
  units INTEGER NOT NULL DEFAULT 1 CHECK(units>0),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  metadata_json TEXT NOT NULL DEFAULT '{}' CHECK(json_valid(metadata_json))
);
CREATE INDEX IF NOT EXISTS ai_usage_events_owner_feature_idx ON ai_usage_events(auth_user_id,feature_key,created_at DESC);
