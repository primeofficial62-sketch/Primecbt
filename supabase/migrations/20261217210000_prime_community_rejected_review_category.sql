-- Let moderators assign a correct category before restoring a rejected feed item.
alter table public.community_rejected_items add column if not exists review_category text;