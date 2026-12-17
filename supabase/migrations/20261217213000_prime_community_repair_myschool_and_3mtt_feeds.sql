-- Replace the HTML-only MySchool endpoint and failing 3MTT RSS endpoint with Google News RSS monitors.
update public.community_opportunity_sources
set website_url='https://myschool.ng/',feed_url='https://news.google.com/rss/search?q=Myschool.ng+Nigeria+admission+JAMB+education+updates&hl=en-NG&gl=NG&ceid=NG:en',
    source_type='publisher',verification_status='pending',verified_at=null,last_checked_at=null,last_http_status=null,last_items_found=0,last_success_at=null,last_error=null,updated_at=now()
where lower(name)='myschool.ng';
update public.community_opportunity_sources
set website_url='https://3mtt.nitda.gov.ng/',feed_url='https://news.google.com/rss/search?q=3MTT+NITDA+Nigeria+digital+skills+training+programme&hl=en-NG&gl=NG&ceid=NG:en',
    source_type='publisher',verification_status='pending',verified_at=null,last_checked_at=null,last_http_status=null,last_items_found=0,last_success_at=null,last_error=null,updated_at=now()
where lower(name)='3mtt';