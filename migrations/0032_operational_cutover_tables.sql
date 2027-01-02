-- PRIME CBT operational cutover: additive D1 tables only.
-- No records are imported, copied, backfilled or deleted by this migration.
-- Supabase remains the Auth identity provider and Paystack Edge Function host.
-- Academic course/question content remains in Turso; binary attachments remain in R2.

-- AI Tutor conversation history and private R2 attachment metadata.
CREATE TABLE IF NOT EXISTS ai_conversations (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES student_profiles(auth_user_id) ON DELETE CASCADE,
  title TEXT NOT NULL DEFAULT 'New chat',
  is_archived INTEGER NOT NULL DEFAULT 0 CHECK(is_archived IN (0,1)),
  metadata_json TEXT NOT NULL DEFAULT '{}' CHECK(json_valid(metadata_json)),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  last_message_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  UNIQUE(id,user_id)
);
CREATE INDEX IF NOT EXISTS ai_conversations_user_updated_idx ON ai_conversations(user_id,is_archived,last_message_at DESC);
CREATE TABLE IF NOT EXISTS ai_messages (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES student_profiles(auth_user_id) ON DELETE CASCADE,
  conversation_id TEXT NOT NULL,
  role TEXT NOT NULL CHECK(role IN ('user','assistant','system')),
  content TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  metadata_json TEXT NOT NULL DEFAULT '{}' CHECK(json_valid(metadata_json)),
  FOREIGN KEY(conversation_id,user_id) REFERENCES ai_conversations(id,user_id) ON DELETE CASCADE,
  UNIQUE(id,user_id)
);
CREATE INDEX IF NOT EXISTS ai_messages_conversation_created_idx ON ai_messages(conversation_id,created_at ASC);
CREATE TABLE IF NOT EXISTS ai_message_attachments (
  id TEXT PRIMARY KEY,
  message_id TEXT NOT NULL,
  conversation_id TEXT NOT NULL,
  user_id TEXT NOT NULL REFERENCES student_profiles(auth_user_id) ON DELETE CASCADE,
  file_name TEXT NOT NULL,
  mime_type TEXT NOT NULL,
  size_bytes INTEGER,
  storage_path TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  FOREIGN KEY(message_id,user_id) REFERENCES ai_messages(id,user_id) ON DELETE CASCADE,
  FOREIGN KEY(conversation_id,user_id) REFERENCES ai_conversations(id,user_id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS ai_message_attachments_message_idx ON ai_message_attachments(message_id);
CREATE INDEX IF NOT EXISTS ai_message_attachments_owner_idx ON ai_message_attachments(user_id,conversation_id);

-- AI Intelligence task state and semantic knowledge. Embeddings are stored as JSON
-- arrays because D1 has no native pgvector operator; cosine ranking is computed in Worker code.
CREATE TABLE IF NOT EXISTS ai_agent_tasks (
  id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL REFERENCES student_profiles(auth_user_id) ON DELETE CASCADE,
  task_type TEXT NOT NULL,
  title TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'queued' CHECK(status IN ('queued','running','completed','failed','cancelled')),
  plan_json TEXT NOT NULL DEFAULT '[]' CHECK(json_valid(plan_json)),
  result_json TEXT CHECK(result_json IS NULL OR json_valid(result_json)),
  error_message TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  completed_at TEXT
);
CREATE INDEX IF NOT EXISTS ai_agent_tasks_owner_created_idx ON ai_agent_tasks(owner_id,created_at DESC);
CREATE TABLE IF NOT EXISTS ai_knowledge_chunks (
  id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL REFERENCES student_profiles(auth_user_id) ON DELETE CASCADE,
  kind TEXT NOT NULL,
  source_id TEXT NOT NULL,
  chunk_index INTEGER NOT NULL,
  content TEXT NOT NULL,
  embedding_json TEXT NOT NULL DEFAULT '[]' CHECK(json_valid(embedding_json)),
  metadata_json TEXT NOT NULL DEFAULT '{}' CHECK(json_valid(metadata_json)),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  UNIQUE(owner_id,kind,source_id,chunk_index)
);
CREATE INDEX IF NOT EXISTS ai_knowledge_chunks_owner_source_idx ON ai_knowledge_chunks(owner_id,kind,source_id,chunk_index);

-- Official quiz challenge operations. Course and question IDs are opaque Turso IDs;
-- question content and answer keys continue to be retrieved from Turso.
CREATE TABLE IF NOT EXISTS quiz_challenges (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL CHECK(length(trim(title)) BETWEEN 3 AND 120),
  course_id TEXT NOT NULL,
  question_count INTEGER NOT NULL CHECK(question_count BETWEEN 5 AND 100),
  duration_minutes INTEGER NOT NULL CHECK(duration_minutes BETWEEN 1 AND 180),
  starts_at TEXT NOT NULL,
  difficulty TEXT NOT NULL DEFAULT 'hard' CHECK(difficulty='hard'),
  status TEXT NOT NULL DEFAULT 'draft' CHECK(status IN ('draft','scheduled','published','cancelled','completed')),
  created_by TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  published_at TEXT
);
CREATE INDEX IF NOT EXISTS quiz_challenges_status_start_idx ON quiz_challenges(status,starts_at);
CREATE INDEX IF NOT EXISTS quiz_challenges_course_idx ON quiz_challenges(course_id);
CREATE TABLE IF NOT EXISTS quiz_challenge_questions (
  id TEXT PRIMARY KEY,
  challenge_id TEXT NOT NULL REFERENCES quiz_challenges(id) ON DELETE CASCADE,
  question_id TEXT NOT NULL,
  position INTEGER NOT NULL CHECK(position>0),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  UNIQUE(challenge_id,question_id),
  UNIQUE(challenge_id,position)
);
CREATE INDEX IF NOT EXISTS quiz_challenge_questions_challenge_idx ON quiz_challenge_questions(challenge_id,position);
CREATE TABLE IF NOT EXISTS quiz_challenge_participants (
  id TEXT PRIMARY KEY,
  challenge_id TEXT NOT NULL REFERENCES quiz_challenges(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES student_profiles(auth_user_id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'registered' CHECK(status IN ('registered','withdrawn')),
  joined_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  last_seen_at TEXT,
  UNIQUE(challenge_id,user_id)
);
CREATE INDEX IF NOT EXISTS quiz_challenge_participants_challenge_idx ON quiz_challenge_participants(challenge_id,joined_at);
CREATE INDEX IF NOT EXISTS quiz_challenge_participants_user_idx ON quiz_challenge_participants(user_id,joined_at DESC);
CREATE INDEX IF NOT EXISTS quiz_challenge_participants_presence_idx ON quiz_challenge_participants(challenge_id,last_seen_at DESC) WHERE status='registered';
CREATE TABLE IF NOT EXISTS quiz_challenge_attempts (
  id TEXT PRIMARY KEY,
  challenge_id TEXT NOT NULL REFERENCES quiz_challenges(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES student_profiles(auth_user_id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'started' CHECK(status IN ('started','submitted','expired')),
  started_at TEXT NOT NULL,
  deadline_at TEXT NOT NULL,
  submitted_at TEXT,
  question_order_json TEXT NOT NULL DEFAULT '[]' CHECK(json_valid(question_order_json)),
  option_orders_json TEXT NOT NULL DEFAULT '{}' CHECK(json_valid(option_orders_json)),
  answers_json TEXT NOT NULL DEFAULT '{}' CHECK(json_valid(answers_json)),
  score INTEGER,
  total_questions INTEGER NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  UNIQUE(challenge_id,user_id),
  CHECK(score IS NULL OR (score>=0 AND score<=total_questions))
);
CREATE INDEX IF NOT EXISTS quiz_challenge_attempts_leaderboard_idx ON quiz_challenge_attempts(challenge_id,status,score DESC,submitted_at);
CREATE TABLE IF NOT EXISTS quiz_challenge_announcements (
  id TEXT PRIMARY KEY,
  challenge_id TEXT NOT NULL REFERENCES quiz_challenges(id) ON DELETE CASCADE,
  message TEXT NOT NULL CHECK(length(trim(message)) BETWEEN 1 AND 500),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS quiz_challenge_announcements_created_idx ON quiz_challenge_announcements(challenge_id,created_at DESC);
CREATE TABLE IF NOT EXISTS quiz_challenge_notification_deliveries (
  challenge_id TEXT NOT NULL REFERENCES quiz_challenges(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES student_profiles(auth_user_id) ON DELETE CASCADE,
  event_key TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  PRIMARY KEY(challenge_id,user_id,event_key)
);

-- Year in Review snapshots and annual award workflow. Snapshot payloads are immutable
-- after publication; admin builds remain explicit operations through the admin API.
CREATE TABLE IF NOT EXISTS prime_student_year_awards (
  award_year INTEGER PRIMARY KEY CHECK(award_year BETWEEN 2020 AND 2100),
  status TEXT NOT NULL DEFAULT 'draft' CHECK(status IN ('draft','ready','published','paused')),
  scoring_weights_json TEXT NOT NULL DEFAULT '{"test_performance":40,"consistency":25,"completed_tests":20,"improvement":15}' CHECK(json_valid(scoring_weights_json)),
  ranking_json TEXT NOT NULL DEFAULT '[]' CHECK(json_valid(ranking_json)),
  winner_user_id TEXT REFERENCES student_profiles(auth_user_id) ON DELETE SET NULL,
  winner_public INTEGER NOT NULL DEFAULT 0 CHECK(winner_public IN (0,1)),
  top10_public INTEGER NOT NULL DEFAULT 0 CHECK(top10_public IN (0,1)),
  approved_by TEXT,
  approved_at TEXT,
  published_at TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE TABLE IF NOT EXISTS prime_student_award_visibility (
  user_id TEXT PRIMARY KEY REFERENCES student_profiles(auth_user_id) ON DELETE CASCADE,
  allow_public_recognition INTEGER NOT NULL DEFAULT 0 CHECK(allow_public_recognition IN (0,1)),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE TABLE IF NOT EXISTS prime_year_review_editions (
  review_year INTEGER PRIMARY KEY CHECK(review_year BETWEEN 2020 AND 2100),
  status TEXT NOT NULL DEFAULT 'draft' CHECK(status IN ('draft','ready','published','paused')),
  admin_message TEXT NOT NULL DEFAULT '',
  published_by TEXT,
  published_at TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE TABLE IF NOT EXISTS prime_year_review_snapshots (
  id TEXT PRIMARY KEY,
  review_year INTEGER NOT NULL REFERENCES prime_year_review_editions(review_year) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES student_profiles(auth_user_id) ON DELETE CASCADE,
  payload_json TEXT NOT NULL DEFAULT '{}' CHECK(json_valid(payload_json)),
  viewed_at TEXT,
  dismissed_at TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  UNIQUE(review_year,user_id)
);
CREATE INDEX IF NOT EXISTS prime_year_review_snapshots_user_year_idx ON prime_year_review_snapshots(user_id,review_year DESC);
CREATE TABLE IF NOT EXISTS prime_year_review_admin_audit (
  id TEXT PRIMARY KEY,
  actor TEXT NOT NULL DEFAULT '',
  action TEXT NOT NULL,
  target_year INTEGER NOT NULL,
  details_json TEXT NOT NULL DEFAULT '{}' CHECK(json_valid(details_json)),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS prime_year_review_admin_audit_year_idx ON prime_year_review_admin_audit(target_year,created_at DESC);

-- Staff applications and role assignments; course IDs remain opaque catalogue identifiers.
CREATE TABLE IF NOT EXISTS user_primary_roles (
  user_id TEXT PRIMARY KEY REFERENCES student_profiles(auth_user_id) ON DELETE CASCADE,
  primary_role TEXT NOT NULL CHECK(primary_role IN ('student','lecturer','hoc','ahoc','super_admin')),
  approved_by TEXT,
  approved_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE TABLE IF NOT EXISTS staff_role_applications (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL UNIQUE REFERENCES student_profiles(auth_user_id) ON DELETE CASCADE,
  requested_role TEXT NOT NULL CHECK(requested_role IN ('lecturer','hoc','ahoc')),
  school_id TEXT,
  department TEXT,
  staff_id TEXT,
  verification_document_url TEXT,
  reason TEXT,
  applicant_name TEXT,
  applicant_email TEXT,
  applicant_student_id TEXT,
  requested_course_ids_json TEXT NOT NULL DEFAULT '[]' CHECK(json_valid(requested_course_ids_json)),
  requested_course_names_json TEXT NOT NULL DEFAULT '[]' CHECK(json_valid(requested_course_names_json)),
  status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','approved','rejected')),
  review_note TEXT,
  reviewed_by TEXT,
  reviewed_at TEXT,
  notification_sent_at TEXT,
  notification_error TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS staff_role_applications_pending_idx ON staff_role_applications(requested_role,created_at DESC) WHERE status='pending';
CREATE TABLE IF NOT EXISTS staff_course_assignments (
  user_id TEXT NOT NULL REFERENCES student_profiles(auth_user_id) ON DELETE CASCADE,
  department_course_id TEXT NOT NULL,
  role TEXT NOT NULL CHECK(role IN ('lecturer','hoc','ahoc')),
  assigned_by TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  PRIMARY KEY(user_id,department_course_id)
);
CREATE UNIQUE INDEX IF NOT EXISTS staff_course_one_hoc_per_course ON staff_course_assignments(department_course_id) WHERE role='hoc';
CREATE UNIQUE INDEX IF NOT EXISTS staff_course_one_ahoc_per_course ON staff_course_assignments(department_course_id) WHERE role='ahoc';

-- Email opt-out/preferences. Auth identity is still validated against Supabase Auth;
-- this table contains preferences only, never credentials or sessions.
CREATE TABLE IF NOT EXISTS email_prefs (
  user_id TEXT PRIMARY KEY REFERENCES student_profiles(auth_user_id) ON DELETE CASCADE,
  opted_out INTEGER NOT NULL DEFAULT 0 CHECK(opted_out IN (0,1)),
  last_seen TEXT,
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS email_prefs_optout_idx ON email_prefs(opted_out,last_seen);

-- Study tools' reading and lesson progress, separate from existing aggregate learning_progress.
CREATE TABLE IF NOT EXISTS material_reading_progress (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES student_profiles(auth_user_id) ON DELETE CASCADE,
  material_id TEXT NOT NULL,
  material_title TEXT,
  course TEXT,
  progress_percent REAL NOT NULL DEFAULT 0 CHECK(progress_percent BETWEEN 0 AND 100),
  total_pages INTEGER,
  completed_at TEXT,
  last_opened_at TEXT,
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  UNIQUE(user_id,material_id)
);
CREATE INDEX IF NOT EXISTS material_reading_progress_user_updated_idx ON material_reading_progress(user_id,updated_at DESC);
CREATE TABLE IF NOT EXISTS lesson_reading_progress (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES student_profiles(auth_user_id) ON DELETE CASCADE,
  lesson_id TEXT NOT NULL,
  last_position REAL NOT NULL DEFAULT 0,
  completed INTEGER NOT NULL DEFAULT 0 CHECK(completed IN (0,1)),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  UNIQUE(user_id,lesson_id)
);
CREATE INDEX IF NOT EXISTS lesson_reading_progress_user_updated_idx ON lesson_reading_progress(user_id,updated_at DESC);

-- Community opportunity/news feed and sync monitoring.
CREATE TABLE IF NOT EXISTS connect_campus_posts (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  body TEXT NOT NULL DEFAULT '',
  full_content TEXT,
  application_steps_json TEXT NOT NULL DEFAULT '[]' CHECK(json_valid(application_steps_json)),
  application_url TEXT,
  image_url TEXT,
  category TEXT,
  created_by TEXT NOT NULL DEFAULT 'PRIME CBT • Automatic update',
  audience_scope TEXT NOT NULL DEFAULT 'global',
  school_id TEXT,
  source_tag TEXT,
  content_tags_json TEXT NOT NULL DEFAULT '[]' CHECK(json_valid(content_tags_json)),
  is_published INTEGER NOT NULL DEFAULT 1 CHECK(is_published IN (0,1)),
  source_url TEXT UNIQUE,
  application_deadline TEXT,
  opportunity_status TEXT,
  source_verified INTEGER NOT NULL DEFAULT 0 CHECK(source_verified IN (0,1)),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS connect_campus_posts_feed_idx ON connect_campus_posts(is_published,created_at DESC);
CREATE INDEX IF NOT EXISTS connect_campus_posts_deadline_idx ON connect_campus_posts(opportunity_status,application_deadline);
CREATE TABLE IF NOT EXISTS community_news_sync_runs (
  id TEXT PRIMARY KEY,
  started_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  finished_at TEXT,
  status TEXT NOT NULL DEFAULT 'running' CHECK(status IN ('running','success','partial','failed')),
  sources_checked INTEGER NOT NULL DEFAULT 0,
  registered_sources INTEGER NOT NULL DEFAULT 0,
  collected INTEGER NOT NULL DEFAULT 0,
  inserted INTEGER NOT NULL DEFAULT 0,
  skipped INTEGER NOT NULL DEFAULT 0,
  failed_sources_json TEXT NOT NULL DEFAULT '[]' CHECK(json_valid(failed_sources_json)),
  error_message TEXT
);
CREATE INDEX IF NOT EXISTS community_news_sync_runs_started_idx ON community_news_sync_runs(started_at DESC);
