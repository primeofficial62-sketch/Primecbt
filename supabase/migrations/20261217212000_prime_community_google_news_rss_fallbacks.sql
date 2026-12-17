-- Replace Bing News endpoints that returned no parseable RSS items with Google News RSS search feeds.
update public.community_opportunity_sources
set feed_url='https://news.google.com/rss/search?q='||split_part(split_part(feed_url,'?q=',2),'&',1)||'&hl=en-NG&gl=NG&ceid=NG:en',
    verification_status='pending',verified_at=null,last_checked_at=null,last_http_status=null,last_items_found=0,last_success_at=null,last_error=null,updated_at=now()
where feed_url like 'https://www.bing.com/news/search?q=%';