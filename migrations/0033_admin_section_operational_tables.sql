-- PRIME CBT admin section completion: additive operational records only.
-- Academic catalogue/questions remain in Turso; PDFs remain in R2.
-- Paystack payment records remain in the new Supabase payment workflow.
-- No existing records are copied, rewritten or deleted.

-- R2 object metadata only; binary files remain in prime-cbt-pdfs.
ALTER TABLE material_registry ADD COLUMN course TEXT;
ALTER TABLE material_registry ADD COLUMN category TEXT;
ALTER TABLE material_registry ADD COLUMN material_type TEXT NOT NULL DEFAULT 'PDF';
ALTER TABLE material_registry ADD COLUMN file_url TEXT;
ALTER TABLE material_registry ADD COLUMN page_count INTEGER;
ALTER TABLE material_registry ADD COLUMN file_hash TEXT;
ALTER TABLE material_registry ADD COLUMN content_fingerprint TEXT;
ALTER TABLE material_registry ADD COLUMN drive_file_id TEXT;
ALTER TABLE material_registry ADD COLUMN source_url TEXT;
ALTER TABLE material_registry ADD COLUMN file_type TEXT;
ALTER TABLE material_registry ADD COLUMN duplicate_flag INTEGER NOT NULL DEFAULT 0;
ALTER TABLE material_registry ADD COLUMN duplicate_candidates TEXT NOT NULL DEFAULT '[]' CHECK(json_valid(duplicate_candidates));

-- Extend the existing campus feed row model to the fields already used by moderation.
ALTER TABLE connect_campus_posts ADD COLUMN attachment_url TEXT;
ALTER TABLE connect_campus_posts ADD COLUMN attachment_name TEXT;
ALTER TABLE connect_campus_posts ADD COLUMN attachment_type TEXT;
ALTER TABLE connect_campus_posts ADD COLUMN attachment_size INTEGER;
ALTER TABLE connect_campus_posts ADD COLUMN is_pinned INTEGER NOT NULL DEFAULT 0;
ALTER TABLE connect_campus_posts ADD COLUMN content_tags TEXT NOT NULL DEFAULT '[]' CHECK(json_valid(content_tags));
ALTER TABLE connect_campus_posts ADD COLUMN application_steps TEXT NOT NULL DEFAULT '[]' CHECK(json_valid(application_steps));
ALTER TABLE connect_campus_posts ADD COLUMN employer_name TEXT;
ALTER TABLE connect_campus_posts ADD COLUMN job_location TEXT;
ALTER TABLE connect_campus_posts ADD COLUMN job_state TEXT;
ALTER TABLE connect_campus_posts ADD COLUMN job_type TEXT;
ALTER TABLE connect_campus_posts ADD COLUMN job_work_mode TEXT;
ALTER TABLE connect_campus_posts ADD COLUMN job_industry TEXT;
ALTER TABLE connect_campus_posts ADD COLUMN job_qualifications TEXT;
ALTER TABLE connect_campus_posts ADD COLUMN job_experience TEXT;
ALTER TABLE connect_campus_posts ADD COLUMN salary_range TEXT;
ALTER TABLE connect_campus_posts ADD COLUMN eligibility_text TEXT;
ALTER TABLE connect_campus_posts ADD COLUMN offer_business_name TEXT;
ALTER TABLE connect_campus_posts ADD COLUMN offer_discount TEXT;
ALTER TABLE connect_campus_posts ADD COLUMN offer_valid_until TEXT;
ALTER TABLE connect_campus_posts ADD COLUMN offer_terms TEXT;
ALTER TABLE connect_campus_posts ADD COLUMN offer_status TEXT;
ALTER TABLE connect_campus_posts ADD COLUMN moderation_status TEXT NOT NULL DEFAULT 'approved';
ALTER TABLE connect_campus_posts ADD COLUMN moderation_note TEXT;

CREATE TABLE IF NOT EXISTS connect_live_classes (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  description TEXT,
  course TEXT,
  instructor TEXT,
  instructor_id TEXT,
  cover_image_url TEXT,
  transcript_text TEXT,
  starts_at TEXT,
  ends_at TEXT,
  meeting_url TEXT,
  replay_url TEXT,
  status TEXT NOT NULL DEFAULT 'scheduled',
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS connect_live_classes_starts_idx ON connect_live_classes(starts_at,status);

CREATE TABLE IF NOT EXISTS connect_campus_events (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  description TEXT,
  event_type TEXT NOT NULL,
  starts_at TEXT,
  ends_at TEXT,
  venue TEXT,
  image_url TEXT,
  registration_url TEXT,
  audience_scope TEXT NOT NULL DEFAULT 'global',
  school_id TEXT,
  source_tag TEXT,
  content_tags TEXT NOT NULL DEFAULT '[]' CHECK(json_valid(content_tags)),
  is_published INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS connect_campus_events_published_idx ON connect_campus_events(is_published,starts_at);

CREATE TABLE IF NOT EXISTS community_categories (
  id TEXT PRIMARY KEY,
  slug TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  content_type TEXT NOT NULL DEFAULT 'both' CHECK(content_type IN ('post','event','both')),
  sort_order INTEGER NOT NULL DEFAULT 0,
  is_active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE TABLE IF NOT EXISTS community_opportunity_sources (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  website_url TEXT,
  feed_url TEXT NOT NULL,
  source_type TEXT NOT NULL DEFAULT 'rss',
  category TEXT,
  is_active INTEGER NOT NULL DEFAULT 1,
  check_interval_minutes INTEGER NOT NULL DEFAULT 60,
  verification_status TEXT NOT NULL DEFAULT 'pending',
  verified_at TEXT,
  last_checked_at TEXT,
  last_http_status INTEGER,
  last_success_at TEXT,
  last_error TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS community_opportunity_sources_active_idx ON community_opportunity_sources(is_active,last_checked_at);

CREATE TABLE IF NOT EXISTS community_rejected_items (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  source_name TEXT,
  source_url TEXT,
  rejection_reason TEXT,
  status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','restored','dismissed')),
  review_category TEXT,
  review_note TEXT,
  reviewed_by TEXT,
  reviewed_at TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS community_rejected_items_status_idx ON community_rejected_items(status,created_at DESC);

CREATE TABLE IF NOT EXISTS achievements (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  slug TEXT NOT NULL UNIQUE,
  description TEXT,
  icon TEXT,
  metric TEXT NOT NULL,
  threshold REAL NOT NULL DEFAULT 0,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE TABLE IF NOT EXISTS discussion_posts (
  id TEXT PRIMARY KEY,
  author_id TEXT,
  course TEXT,
  title TEXT NOT NULL,
  body TEXT NOT NULL DEFAULT '',
  is_pinned INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE TABLE IF NOT EXISTS discussion_replies (
  id TEXT PRIMARY KEY,
  post_id TEXT NOT NULL REFERENCES discussion_posts(id) ON DELETE CASCADE,
  author_id TEXT,
  body TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS discussion_replies_post_idx ON discussion_replies(post_id,created_at);

-- Legacy support/review queues remain empty unless a future supported intake flow writes them.
CREATE TABLE IF NOT EXISTS support_tickets (
  id TEXT PRIMARY KEY,
  subject TEXT,
  email TEXT,
  message TEXT,
  status TEXT NOT NULL DEFAULT 'open',
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE TABLE IF NOT EXISTS reviews (
  id TEXT PRIMARY KEY,
  user_name TEXT,
  user_email TEXT,
  category TEXT,
  rating INTEGER,
  message TEXT,
  status TEXT NOT NULL DEFAULT 'new',
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE TABLE IF NOT EXISTS pro_packages (
  id TEXT PRIMARY KEY,
  code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  price_kobo INTEGER NOT NULL,
  original_price_kobo INTEGER,
  months INTEGER NOT NULL DEFAULT 1,
  sort_order INTEGER NOT NULL DEFAULT 0,
  active INTEGER NOT NULL DEFAULT 1,
  benefits TEXT NOT NULL DEFAULT '[]' CHECK(json_valid(benefits)),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE TABLE IF NOT EXISTS site_settings (
  id INTEGER PRIMARY KEY CHECK(id=1),
  maintenance_mode INTEGER NOT NULL DEFAULT 0,
  message TEXT NOT NULL DEFAULT '',
  allowed_emails TEXT NOT NULL DEFAULT '[]' CHECK(json_valid(allowed_emails)),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
INSERT OR IGNORE INTO site_settings(id,maintenance_mode,message,allowed_emails) VALUES(1,0,'','[]');

ALTER TABLE community_news_sync_runs ADD COLUMN failed_sources TEXT NOT NULL DEFAULT '[]' CHECK(json_valid(failed_sources));

ALTER TABLE community_opportunity_sources ADD COLUMN last_items_found INTEGER NOT NULL DEFAULT 0;

CREATE TABLE IF NOT EXISTS pro_waitlist (
  user_id TEXT PRIMARY KEY,
  email TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  notified_at TEXT,
  metadata_json TEXT NOT NULL DEFAULT '{}' CHECK(json_valid(metadata_json))
);
CREATE INDEX IF NOT EXISTS pro_waitlist_notified_idx ON pro_waitlist(notified_at,created_at);

CREATE TABLE IF NOT EXISTS premium_admin_audit (
  id TEXT PRIMARY KEY,
  actor_email TEXT NOT NULL DEFAULT '',
  actor_role TEXT NOT NULL DEFAULT 'admin',
  action TEXT NOT NULL,
  category TEXT NOT NULL,
  target_type TEXT NOT NULL,
  target_id TEXT NOT NULL DEFAULT '',
  previous_state TEXT NOT NULL DEFAULT '{}' CHECK(json_valid(previous_state)),
  new_state TEXT NOT NULL DEFAULT '{}' CHECK(json_valid(new_state)),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS premium_admin_audit_target_time_idx ON premium_admin_audit(target_type,target_id,created_at DESC);
CREATE INDEX IF NOT EXISTS premium_admin_audit_time_idx ON premium_admin_audit(created_at DESC);
