-- Additive D1 operational tables for Admin sections that previously depended on
-- the retired generic Supabase database path. No data is imported from Supabase.
-- Existing student/Auth/Paystack records are untouched.

-- Support, reviews and discussion moderation.
CREATE TABLE IF NOT EXISTS support_tickets (
  id TEXT PRIMARY KEY,
  user_id TEXT,
  email TEXT NOT NULL DEFAULT '',
  subject TEXT NOT NULL DEFAULT '',
  message TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'open',
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  resolved_at TEXT
);
CREATE INDEX IF NOT EXISTS support_tickets_status_created_idx ON support_tickets(status, created_at DESC);

CREATE TABLE IF NOT EXISTS reviews (
  id TEXT PRIMARY KEY,
  user_id TEXT,
  user_name TEXT NOT NULL DEFAULT '',
  user_email TEXT NOT NULL DEFAULT '',
  category TEXT NOT NULL DEFAULT 'general',
  rating INTEGER,
  message TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'pending',
  review_note TEXT NOT NULL DEFAULT '',
  reviewed_by TEXT,
  reviewed_at TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS reviews_status_created_idx ON reviews(status, created_at DESC);

CREATE TABLE IF NOT EXISTS discussion_posts (
  id TEXT PRIMARY KEY,
  author_id TEXT,
  title TEXT NOT NULL DEFAULT '',
  body TEXT NOT NULL DEFAULT '',
  course TEXT NOT NULL DEFAULT '',
  is_pinned INTEGER NOT NULL DEFAULT 0 CHECK(is_pinned IN (0,1)),
  status TEXT NOT NULL DEFAULT 'published',
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  deleted_at TEXT
);
CREATE INDEX IF NOT EXISTS discussion_posts_status_created_idx ON discussion_posts(status, created_at DESC);

CREATE TABLE IF NOT EXISTS discussion_replies (
  id TEXT PRIMARY KEY,
  post_id TEXT NOT NULL REFERENCES discussion_posts(id) ON DELETE CASCADE,
  author_id TEXT,
  body TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  deleted_at TEXT
);
CREATE INDEX IF NOT EXISTS discussion_replies_post_created_idx ON discussion_replies(post_id, created_at ASC);

-- Live classes and campus events.
CREATE TABLE IF NOT EXISTS connect_live_classes (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL DEFAULT '',
  description TEXT NOT NULL DEFAULT '',
  course TEXT NOT NULL DEFAULT '',
  instructor TEXT NOT NULL DEFAULT '',
  instructor_id TEXT,
  cover_image_url TEXT NOT NULL DEFAULT '',
  transcript_text TEXT NOT NULL DEFAULT '',
  starts_at TEXT,
  ends_at TEXT,
  meeting_url TEXT NOT NULL DEFAULT '',
  replay_url TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'scheduled',
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS connect_live_classes_status_start_idx ON connect_live_classes(status, starts_at);

CREATE TABLE IF NOT EXISTS connect_campus_events (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL DEFAULT '',
  description TEXT NOT NULL DEFAULT '',
  event_type TEXT NOT NULL DEFAULT 'event',
  starts_at TEXT,
  ends_at TEXT,
  venue TEXT NOT NULL DEFAULT '',
  image_url TEXT NOT NULL DEFAULT '',
  registration_url TEXT NOT NULL DEFAULT '',
  audience_scope TEXT NOT NULL DEFAULT 'all',
  school_id TEXT,
  source_tag TEXT NOT NULL DEFAULT 'admin',
  content_tags TEXT NOT NULL DEFAULT '[]' CHECK(json_valid(content_tags)),
  is_published INTEGER NOT NULL DEFAULT 0 CHECK(is_published IN (0,1)),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS connect_campus_events_published_start_idx ON connect_campus_events(is_published, starts_at);

-- Announcement source catalogue, categories and moderation review queue.
CREATE TABLE IF NOT EXISTS community_categories (
  id TEXT PRIMARY KEY,
  slug TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  content_type TEXT NOT NULL DEFAULT 'announcement',
  sort_order INTEGER NOT NULL DEFAULT 0,
  is_active INTEGER NOT NULL DEFAULT 1 CHECK(is_active IN (0,1)),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS community_categories_active_order_idx ON community_categories(is_active, sort_order, name);

CREATE TABLE IF NOT EXISTS community_opportunity_sources (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  website_url TEXT NOT NULL DEFAULT '',
  feed_url TEXT NOT NULL DEFAULT '',
  source_type TEXT NOT NULL DEFAULT 'website',
  category TEXT NOT NULL DEFAULT 'general',
  is_active INTEGER NOT NULL DEFAULT 1 CHECK(is_active IN (0,1)),
  check_interval_minutes INTEGER NOT NULL DEFAULT 60,
  verification_status TEXT NOT NULL DEFAULT 'pending',
  verified_at TEXT,
  last_checked_at TEXT,
  last_http_status INTEGER,
  last_items_found INTEGER NOT NULL DEFAULT 0,
  last_success_at TEXT,
  last_error TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS community_opportunity_sources_active_idx ON community_opportunity_sources(is_active, name);

CREATE TABLE IF NOT EXISTS community_rejected_items (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL DEFAULT '',
  source_name TEXT NOT NULL DEFAULT '',
  rejection_reason TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'rejected',
  review_category TEXT NOT NULL DEFAULT '',
  review_note TEXT NOT NULL DEFAULT '',
  reviewed_by TEXT,
  reviewed_at TEXT,
  source_url TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS community_rejected_items_status_created_idx ON community_rejected_items(status, created_at DESC);

-- Achievement catalogue managed by Admin.
CREATE TABLE IF NOT EXISTS achievements (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  slug TEXT NOT NULL UNIQUE,
  description TEXT NOT NULL DEFAULT '',
  icon TEXT NOT NULL DEFAULT '',
  metric TEXT NOT NULL DEFAULT '',
  threshold REAL NOT NULL DEFAULT 0,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS achievements_sort_order_idx ON achievements(sort_order, title);

-- Extend the D1 campus feed record to cover the existing Admin editor fields.
-- The *_json columns remain the ingestion contract for the scheduled community worker.
ALTER TABLE connect_campus_posts ADD COLUMN application_steps TEXT NOT NULL DEFAULT '';
ALTER TABLE connect_campus_posts ADD COLUMN content_tags TEXT NOT NULL DEFAULT '[]' CHECK(json_valid(content_tags));
ALTER TABLE connect_campus_posts ADD COLUMN employer_name TEXT NOT NULL DEFAULT '';
ALTER TABLE connect_campus_posts ADD COLUMN job_location TEXT NOT NULL DEFAULT '';
ALTER TABLE connect_campus_posts ADD COLUMN job_state TEXT NOT NULL DEFAULT '';
ALTER TABLE connect_campus_posts ADD COLUMN job_type TEXT NOT NULL DEFAULT '';
ALTER TABLE connect_campus_posts ADD COLUMN job_work_mode TEXT NOT NULL DEFAULT '';
ALTER TABLE connect_campus_posts ADD COLUMN job_industry TEXT NOT NULL DEFAULT '';
ALTER TABLE connect_campus_posts ADD COLUMN job_qualifications TEXT NOT NULL DEFAULT '';
ALTER TABLE connect_campus_posts ADD COLUMN job_experience TEXT NOT NULL DEFAULT '';
ALTER TABLE connect_campus_posts ADD COLUMN salary_range TEXT NOT NULL DEFAULT '';
ALTER TABLE connect_campus_posts ADD COLUMN eligibility_text TEXT NOT NULL DEFAULT '';
ALTER TABLE connect_campus_posts ADD COLUMN offer_business_name TEXT NOT NULL DEFAULT '';
ALTER TABLE connect_campus_posts ADD COLUMN offer_discount TEXT NOT NULL DEFAULT '';
ALTER TABLE connect_campus_posts ADD COLUMN offer_valid_until TEXT;
ALTER TABLE connect_campus_posts ADD COLUMN offer_terms TEXT NOT NULL DEFAULT '';
ALTER TABLE connect_campus_posts ADD COLUMN offer_status TEXT NOT NULL DEFAULT '';
ALTER TABLE connect_campus_posts ADD COLUMN attachment_url TEXT NOT NULL DEFAULT '';
ALTER TABLE connect_campus_posts ADD COLUMN attachment_name TEXT NOT NULL DEFAULT '';
ALTER TABLE connect_campus_posts ADD COLUMN attachment_type TEXT NOT NULL DEFAULT '';
ALTER TABLE connect_campus_posts ADD COLUMN attachment_size INTEGER NOT NULL DEFAULT 0;
ALTER TABLE connect_campus_posts ADD COLUMN is_pinned INTEGER NOT NULL DEFAULT 0 CHECK(is_pinned IN (0,1));
ALTER TABLE connect_campus_posts ADD COLUMN moderation_status TEXT NOT NULL DEFAULT 'approved';
ALTER TABLE connect_campus_posts ADD COLUMN moderation_note TEXT NOT NULL DEFAULT '';
