-- Recheck active feeds after enabling safe publisher-link parsing for aggregators.
update public.community_opportunity_sources set last_checked_at=null where is_active=true and feed_url is not null;