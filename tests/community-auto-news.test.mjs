import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { classify, extractStructuredOpportunity, opportunityMeta, validSourceUrl, parseFeed, extractArticleImage, alternateNewsFeedUrl, extractCanonicalArticleUrl, fetchGrantsGovOpportunities, fetchFeed, sourceRetryDelayMs, pendingSourceProbeDelayMs } from '../src/handlers/community-news.mjs';
const read = (path) => readFile(new URL('../' + path, import.meta.url), 'utf8');

test('automatic Community news sync is scheduled and source attribution is rendered', async () => {
 const worker = await read('src/index.mjs');
 const deployWorkflow = await read('.github/workflows/deploy-cloudflare.yml');
 const config = await read('wrangler.jsonc');
 const sync = await read('src/handlers/community-news.mjs');
 const migration = await read('supabase/migrations/20261217190000_prime_community_automatic_news.sql');
 const client = await read('community.js');
 const reader = await read('community-read.js');
 const metadataMigration = await read('supabase/migrations/20261217203000_prime_community_opportunity_metadata.sql');
 const studentOpportunityMigration = await read('supabase/migrations/20261218213000_prime_community_student_first_opportunities.sql');
 const upsertMigration = await read('supabase/migrations/20261217204500_prime_community_source_upsert_index.sql');
 const monitorMigration = await read('supabase/migrations/20261218170000_community_news_sync_monitoring.sql');
 const syncLockMigration = await read('supabase/migrations/20261217221000_prime_community_sync_single_flight_lock.sql');
 const leaseRecoveryMigration = await read('supabase/migrations/20261220234532_prime_community_collector_runtime_recovery.sql');
 const batchMigration = await read('supabase/migrations/20261218180000_prime_community_sync_batch_rpc.sql');
 const intelligenceMigration = await read('supabase/migrations/20261217192000_prime_community_intelligence_control_centre.sql');
 const healthMigration = await read('supabase/migrations/20261217193000_prime_community_intelligence_health.sql');
 const offerMigration = await read('supabase/migrations/20261217194000_prime_community_offer_status_upsert.sql');
 const sourceRepairMigration = await read('supabase/migrations/20261217195000_prime_community_source_feed_repairs.sql');
 const lifecycleMigration = await read('supabase/migrations/20261217207000_prime_community_opportunity_lifecycle_rpc.sql');
 const moderationMigration = await read('supabase/migrations/20261217209000_prime_community_preserve_moderation_decisions.sql');
 const rejectedCategoryMigration = await read('supabase/migrations/20261217210000_prime_community_rejected_review_category.sql');
 const expandedSourceMigration = await read('supabase/migrations/20261217205000_prime_community_expand_education_tech_source_feeds.sql');
 const jobDealMigration = await read('supabase/migrations/20261217203000_prime_community_job_and_deal_source_monitors.sql');
 const grantCategoryMigration = await read('supabase/migrations/20261217164705_prime_community_grants_category.sql');
 const techPaginationMigration = await read('supabase/migrations/20261218200000_prime_community_tech_category_and_member_pagination.sql');
 const syncTagMigration = await read('supabase/migrations/20261218210000_prime_community_sync_refresh_tech_tags.sql');
 assert.match(worker,/runCommunityNewsSync/);
 assert.match(worker,/controller\.cron === "\* \* \* \* \*"/);
 assert.doesNotMatch(config,/"\*\/2 \* \* \* \*"/);
 assert.match(worker,/getUTCMinutes\(\) % 2 === 1/);
 assert.match(worker,/action: "run_jobs"/);
 assert.match(sync,/myschool\.ng/);
 assert.match(sync,/campusportalng\.com/);
 assert.doesNotMatch(sync,/fmino\.gov\.ng/);
 assert.match(sync,/scholarshipregion\.com/);
 assert.match(sync,/unesco\.org/);
 assert.match(sync,/MAX_AGE_DAYS = 30/);
 assert.match(sync,/published > now \+ 5 \* 60 \* 1000/);
 assert.match(sync,/registeredSources: registry\.length/);
 assert.match(sync,/community_opportunity_sources/);
 assert.match(sync,/const MAX_FEEDS_PER_RUN = 7/);
 assert.match(sync,/const SOURCE_RETRY_DELAY_MS = 10 \* 60 \* 1000/);
 assert.match(sync,/last_error,last_error_at/);
 assert.match(sync,/lastError: row\.last_error/);
 assert.match(sync,/const dueSources = registry\.map/);
 assert.ok(sync.includes("HTTP (?:429|503)"));
 assert.match(sync,/HTTP \(429\|503\)\\b/);
 assert.match(sync,/30 \* 60 \* 1000/);
 assert.match(sync,/15 \* 60 \* 1000/);
 assert.match(sync,/lastChecked \+ \(retrying \? retryDelay : source\.checkInterval \* 60000\)/);
 assert.match(sync,/const fallbackUrl = alternateNewsFeedUrl\(source\.url\)/);
 assert.ok(sync.includes("HTTP (?:429|503)"));
 assert.match(sync,/Bing News RSS/);
 assert.match(sync,/sort\(\(a, b\) => a\.nextDueAt - b\.nextDueAt/);
 assert.match(sync,/dueSources\.slice\(0, MAX_FEEDS_PER_RUN\)/);
 assert.match(sync,/queueRemaining: Math\.max\(0, dueSources\.length - activeFeeds\.length\)/);
 assert.match(sync,/attempt <= 2/);
 assert.match(sync,/setTimeout\(resolve, 1200\)/);
 assert.doesNotMatch(sync,/Math\.floor\(now \/ 60000\) % batchCount/);
 assert.match(sync,/maxFeedsPerRun: MAX_FEEDS_PER_RUN/);
 assert.ok(sync.indexOf('await saveSourceHealth(env, health)') < sync.indexOf('const backfilledImages = await backfillMissingAnnouncementImages(env)'));



 assert.match(sync,/Opportunity Desk/);
 assert.match(sync,/SOURCE_DIRECTORY/);
 assert.match(sync,/MAX_ITEMS_PER_FEED = 20/);
 assert.match(sync,/MAX_TOTAL_ITEMS = 250/);
 assert.match(sync,/MAX_ARTICLE_IMAGE_LOOKUPS = 8/);
 assert.match(sync,/workers = Array\.from\(\{ length: 6 \}/);
 assert.match(sync,/const activeFeeds = dueSources\.slice\(0, MAX_FEEDS_PER_RUN\)/);
 assert.match(sync,/prime_community_sync_upsert/);
 assert.match(sync,/category: "Grant"/);
 assert.match(sync,/category: "Tech"/);
 assert.match(sync,/category: "Job Vacancies"/);
 assert.match(sync,/category: "Deals & Bonanzas"/);
 assert.match(sync,/Nigeria Nationwide Jobs Monitor/);
 assert.match(sync,/Christmas Bonanza Monitor/);
 assert.match(sync,/JAMB Official Updates Monitor/);
 assert.match(sync,/FUNAAB Official Updates Monitor/);
 assert.match(sync,/NANS Official Updates Monitor/);
 assert.ok(!sync.includes('https://punchng.com/feed/'));
 assert.ok(!sync.includes('https://www.vanguardngr.com/feed/'));
 assert.match(sync,/return null;/);
 assert.match(sync,/AI and Developer Challenge Monitor/);
 assert.match(sync,/Techpoint Africa News Monitor/);
 assert.match(sync,/Data Science Challenge Monitor/);
 assert.match(sync,/Devfolio Hackathons/);
 assert.match(sync,/const techTraining = \/\\b\(\?:tech\|technology\|software/);
 assert.match(sync,/coding challenge/);
 assert.match(sync,/TechCabal/);
 assert.match(sync,/Techpoint Africa/);
 assert.match(sync,/Global Hackathon Monitor/);
 assert.match(sync,/Africa Tech Jobs Monitor/);
 assert.match(sync,/Devpost Hackathons/);
 assert.match(sync,/FreeTender Open Grants Monitor/);
 assert.match(sync,/Grants.gov Federal Opportunities/);
 assert.match(sync,/UKRI Research Funding Opportunities/);
 assert.match(sync,/IDRC Global South Funding/);
 assert.match(sync,/Nigeria Business Grants Monitor/);
 assert.ok(sync.includes('https://www.bing.com/news/search'));
 assert.ok(!sync.includes('news.google.com/rss/search'));
 assert.match(sync,/African Startup Grants Monitor/);
 assert.match(sync,/Women Entrepreneurs Grants Monitor/);
 assert.match(sync,/Tony Elumelu Foundation/);
 assert.match(sync,/Africa Enterprise Challenge Fund/);
 assert.match(client,/item=>!\(item\.source_url&&item\.opportunity_status==='expired'\)/);
 assert.ok(client.includes("const categories=["));
 assert.match(client,/ANNOUNCEMENT_CATEGORIES/);
 assert.match(client,/item\.offer_status!=='expired'/);
 assert.ok(techPaginationMigration.includes("values ('Tech','Tech','both',85,true)"));
 assert.ok(techPaginationMigration.includes('connect_group_member_profiles_page'));
 assert.ok(syncTagMigration.includes('content_tags = coalesce(item.tags, p.content_tags)'));
 assert.match(grantCategoryMigration,/values \('Grant', 'Grant', 'post', 75, true\)/);
 assert.match(sync,/Scholarship News Monitor/);
 assert.match(sync,/Remote Careers Monitor/);
 assert.match(sync,/details\.sourceUrl/);
 assert.match(sync,/community_news_sync_runs/);
 assert.match(batchMigration,/audience_scope/);
  assert.match(batchMigration,/\x27global\x27/);
 assert.match(migration,/connect_campus_posts_source_url_uidx/);
 assert.match(client,/source_url/);
 assert.match(client,/window\.setInterval\(\(\)=>\{if\(!document\.hidden&&db&&session&&!refreshing\)scheduleFeedRefresh\(0\)/);
 assert.match(client,/chronological=/);
 assert.match(client,/application_deadline/);
 // Structured opportunity details intentionally live on the Read more page, not feed cards.
 assert.doesNotMatch(client,/community-opportunity-meta/);
 assert.match(client,/item\.opportunity_status==='expired'/);
 assert.doesNotMatch(client,/!\['open','upcoming'\]\.includes\(item\.opportunity_status\)/);
 assert.doesNotMatch(client,/View original source/);
 assert.match(client,/noopener noreferrer/);
 assert.match(reader,/application_deadline/);
 assert.match(reader,/source_verified/);
 assert.match(reader,/full_content/);
 assert.match(reader,/application_steps/);
 assert.match(reader,/application_url/);
 assert.match(batchMigration,/application_steps/);
 assert.match(batchMigration,/full_content/);
 assert.match(batchMigration,/application_url/);
 assert.match(batchMigration,/prime_community_sync_upsert/);
 assert.match(batchMigration,/pg_try_advisory_xact_lock/);
 assert.match(batchMigration,/source_verified/);
 assert.match(worker,/searchParams\.get\("check"\) === "1"/);
 const syncRoute = worker.slice(worker.indexOf('if (incomingUrl.pathname === "/api/community-news-sync")'));
 assert.ok(syncRoute.indexOf('validSecrets.some(secret => token === secret)') < syncRoute.indexOf('searchParams.get("check") === "1"'));
 assert.match(deployWorkflow,/wrangler secret put CRON_SECRET --name primecbt/);
 assert.match(deployWorkflow,/wrangler secret put COMMUNITY_SYNC_SECRET --name primecbt/);
 assert.ok(syncRoute.indexOf('searchParams.get("check") === "1"') < syncRoute.indexOf('const startedAt = new Date().toISOString();'));
 assert.match(deployWorkflow,/api\/community-news-sync\?check=1/);
 assert.match(worker,/startCommunityNewsSyncRun/);
 assert.match(worker,/finishCommunityNewsSyncRun/);
 assert.match(worker,/x-community-sync-secret/);
 assert.match(worker,/async function primeAiAccessResponse[\s\S]*?request.headers.get\("authorization"\)/);
 assert.match(deployWorkflow,/X-Community-Sync-Secret/);
 assert.match(deployWorkflow,/Authorization: Bearer \$COMMUNITY_SYNC_SECRET/);
 assert.match(deployWorkflow,/--retry 4 --retry-delay 5 --retry-all-errors/);
 assert.match(worker,/api\/community-image/);
 assert.match(sync,/handleCommunityImage/);
 assert.match(metadataMigration,/application_deadline date/);
 assert.match(metadataMigration,/opportunity_status/);
 assert.match(studentOpportunityMigration,/community_opportunity_sources/);
 assert.match(studentOpportunityMigration,/Deals & Bonanzas/);
 assert.match(studentOpportunityMigration,/Job Vacancies/);
 assert.match(upsertMigration,/connect_campus_posts_source_url_unique_idx/);
 assert.match(monitorMigration,/community_news_sync_runs/);
 assert.match(sync,/loadConfiguredFeeds/);
 assert.match(sync,/sourceVerified: verified/);
 assert.match(sync,/allowExternalLinks/);
 assert.match(sync,/AbortSignal\.timeout\(8000\)/);
 assert.match(sync,/feedWorkers = Array\.from\(\{ length: 2 \}/);
 assert.match(sync,/attempt <= 2/);
 assert.match(sync,/prime_community_start_sync_run/);
 assert.match(sync,/prime_community_release_sync_run/);
 assert.match(worker,/collection_already_running/);
 assert.match(syncLockMigration,/locked_until/);
 assert.match(syncLockMigration,/prime_community_start_sync_run/);
 assert.match(sync,/AbortSignal\.timeout\(10000\)/);
 assert.match(sync,/prime_community_source_health_batch/);
 assert.match(sync,/community_rejected_items/);
 assert.match(sync,/processCommunityOpportunityLifecycle/);
 assert.match(sync,/extractStructuredOpportunity/);
 assert.match(intelligenceMigration,/community_rejected_items/);
 assert.match(intelligenceMigration,/interest_categories/);
 assert.match(intelligenceMigration,/moderation_status/);
 assert.match(healthMigration,/prime_community_source_health_batch/);
 assert.match(offerMigration,/offerStatus/);
 assert.match(lifecycleMigration,/prime_community_opportunity_lifecycle/);
 assert.match(lifecycleMigration,/community_deadline_reminders/);
 assert.match(moderationMigration,/p.moderation_status='pending'/);
 assert.match(rejectedCategoryMigration,/review_category/);
 assert.match(jobDealMigration,/MyJobMag Nigeria Jobs Monitor/);
 assert.match(sourceRepairMigration,/NELFUND Official Updates Monitor/);
 assert.match(monitorMigration,/enable row level security/);
 assert.match(monitorMigration,/community_news_sync_runs/);
});

test('Bing-style RSS entries resolve to secure external publisher URLs', () => {
 const entries = parseFeed(
  '<rss><channel><item><title>Graduate trainee opportunity in Lagos</title><link>https://publisher.example/jobs/graduate-trainee</link><pubDate>Thu, 17 Dec 2026 10:00:00 GMT</pubDate><description>Applications are open for Nigerian graduates.</description></item></channel></rss>',
  { id: 'source-1', name: 'Jobs Monitor', host: 'www.bing.com', allowExternalLinks: true, tier: 'publisher', sourceVerified: false }
 );
 assert.equal(entries.length, 1);
 assert.equal(entries[0].sourceUrl, 'https://publisher.example/jobs/graduate-trainee');
 assert.equal(entries[0].sourceName, 'Jobs Monitor');
});


test('Google News RSS aggregator links parse as HTTPS feed articles', () => {
 const entries = parseFeed(
  '<rss><channel><item><title>NYSC mobilisation update</title><link>https://news.google.com/rss/articles/CBMiQ0FVX3lxTE9x?oc=5</link><pubDate>Sat, 19 Dec 2026 10:00:00 GMT</pubDate><description>Official service year update.</description></item></channel></rss>',
  { id: 'google-news-nysc', name: 'NYSC', host: 'news.google.com', url: 'https://news.google.com/rss/search?q=NYSC', allowExternalLinks: true, tier: 'publisher', sourceVerified: true }
 );
 assert.equal(entries.length, 1);
 assert.match(entries[0].sourceUrl, /^https:\/\/news\.google\.com\/rss\/articles\//);
});

test('Atom feeds parse alternate links, updated timestamps and summaries', () => {
 const entries = parseFeed(
  '<feed xmlns="http://www.w3.org/2005/Atom"><entry><title>Student technology fellowship</title><link rel="alternate" href="https://publisher.example/fellowship"/><updated>2026-12-17T10:00:00Z</updated><summary>Applications are open for students.</summary></entry></feed>',
  { id: 'source-2', name: 'Atom Monitor', host: 'www.bing.com', allowExternalLinks: true, tier: 'publisher', sourceVerified: false }
 );
 assert.equal(entries.length, 1);
 assert.equal(entries[0].sourceUrl, 'https://publisher.example/fellowship');
 assert.match(entries[0].description, /Applications are open/);
 assert.equal(entries[0].publishedAt, '2026-12-17T10:00:00.000Z');
});

test('Atom and RSS link extraction handles namespaced links, protocol-relative URLs and safe relative URLs', () => {
 const namespaced = parseFeed(
  '<feed><entry><title>GitHub security update</title><atom:link xmlns:atom="http://www.w3.org/2005/Atom" rel="alternate" href="https://github.blog/changelog/security-update/"/><updated>2026-12-19T08:00:00Z</updated></entry></feed>',
  { id: 'github-blog', name: 'GitHub Blog', host: 'github.blog', url: 'https://github.blog/feed/', tier: 'publisher' }
 );
 assert.equal(namespaced.length, 1);
 assert.equal(namespaced[0].sourceUrl, 'https://github.blog/changelog/security-update/');
 const relative = parseFeed(
  '<rss><channel><item><title>Relative article</title><link>/news/student-opportunity</link></item></channel></rss>',
  { id: 'relative-feed', name: 'Publisher', host: 'publisher.example', url: 'https://publisher.example/feed.xml', tier: 'publisher' }
 );
 assert.equal(relative.length, 1);
 assert.equal(relative[0].sourceUrl, 'https://publisher.example/news/student-opportunity');
 const unsafe = parseFeed(
  '<feed><entry><title>Unsafe article</title><link href="http://publisher.example/insecure" rel="alternate"/></entry></feed>',
  { id: 'unsafe-feed', name: 'Publisher', host: 'publisher.example', url: 'https://publisher.example/feed.xml', tier: 'publisher' }
 );
 assert.equal(unsafe.length, 0);
});

test('Atom feed falls back to a safe HTTPS href when rel is non-standard', () => {
 const entries = parseFeed(
  '<feed><entry><title>Publisher update</title><link rel="related" href="https://github.blog/changelog/example/"/></entry></feed>',
  { id: 'github-blog', name: 'GitHub Blog', host: 'github.blog', url: 'https://github.blog/feed/', tier: 'publisher' }
 );
 assert.equal(entries.length, 1);
 assert.equal(entries[0].sourceUrl, 'https://github.blog/changelog/example/');
});

test('RSS aggregators may link to secure external publisher articles without allowing HTTP links', () => {
 assert.equal(validSourceUrl('https://publisher.example/jobs/123', 'www.bing.com', true), 'https://publisher.example/jobs/123');
 assert.equal(validSourceUrl('http://publisher.example/jobs/123', 'www.bing.com', true), '');
 assert.equal(validSourceUrl('https://www.github.blog/2026/update', 'github.blog', false), 'https://www.github.blog/2026/update');
 assert.equal(validSourceUrl('https://unrelated.example/story', 'github.blog', false), '');
 assert.equal(validSourceUrl('https://publisher.example/jobs/123?utm_source=feed&fbclid=abc#details', 'publisher.example', false), 'https://publisher.example/jobs/123');
});

test('job and offer metadata extraction returns structured, evidence-backed fields', () => {
 const job = extractStructuredOpportunity({
  category: 'Job Vacancies',
  title: 'Acme is hiring a Software Engineer in Lagos',
  description: 'Full-time remote role. Salary: ₦250,000 per month. Requirements: BSc Computer Science with 2 years experience.'
 });
 assert.equal(job.employerName, 'Acme');
 assert.equal(job.jobState, 'Lagos');
 assert.equal(job.jobLocation, 'Lagos State, Nigeria');
 assert.equal(job.jobType, 'Full-time');
 assert.equal(job.jobWorkMode, 'Remote');
 assert.equal(job.jobIndustry, 'Technology');
 assert.match(job.salaryRange, /₦250,000/);
 assert.match(job.jobQualifications, /BSc/);
 assert.match(job.jobExperience, /2 years/);
 const offer = extractStructuredOpportunity({ category: 'Deals & Bonanzas', title: 'Jumia Christmas Bonanza: 20% off', description: 'Limited offer.' });
 assert.equal(offer.offerBusinessName, 'Jumia');
 assert.equal(offer.offerDiscount, '20% off');
 const deadline = opportunityMeta('Jumia Christmas Bonanza: offer valid until 2026-12-31', '', '2026-12-17', 'Deals & Bonanzas');
 assert.equal(deadline.offerValidUntil, '2026-12-31');
 assert.equal(deadline.offerStatus, 'active');
});

test('Announcement taxonomy classifies all student categories and blocks political stories before keyword matching', () => {
 assert.deepEqual(classify('Fully funded scholarship opens for undergraduates', 'Applications are now open.'), { category: 'Scholarships & Grants', tags: ['scholarship','funding','opportunity'] });
 assert.equal(classify('Small business grant applications open for startups', 'Entrepreneurs can apply for seed funding.' ).category, 'Grant');
 assert.equal(classify('Remote graduate trainee vacancy opens', 'Applications are invited from recent graduates.').category, 'Job Vacancies');
 assert.equal(classify('AI hackathon invites student developers', 'Build a machine learning prototype.').category, 'Tech');
 assert.equal(classify('National essay competition for undergraduates', 'Cash prizes for winners.').category, 'Competitions');
 assert.equal(classify('Student webinar and campus workshop registration opens', 'Join the event online.').category, 'Events & Programmes');
 assert.equal(classify('Student data discount and free data bonus', 'Limited-time offer.').category, 'Deals & Bonanzas');
 assert.equal(classify('University academic calendar updated', 'Students should check the new academic schedule.').category, 'Education News');
 assert.equal(classify('Senate approves new student scholarship programme', 'The Senate approved a scholarship grant for students.'), null);
 assert.equal(classify('APC launches a grant for young entrepreneurs', 'The political party announced a new business grant.'), null);
 assert.equal(classify('Governor announces a university coding challenge', 'The governor launched a student hackathon.'), null);
});

test('Tech classifier captures AI and developer challenges without mistaking campus names for technology news', () => {
  assert.equal(classify('Celebrity falls during holiday trip', 'The article page footer mentions technology and software tools.', 'Punch'), null);
  assert.equal(classify('FG upgrades YABATECH and KADPOLY to universities', 'The institutions will expand teaching and student access to technology.', 'Nigerian Tribune').category, 'Education News');
  assert.equal(classify('National political debate continues', 'General political coverage unrelated to this feed.', 'Unknown Publisher'), null);
  assert.equal(classify('Graduate trainee vacancy opens in Lagos', 'Applications are open to recent graduates.', 'Nigeria Nationwide Jobs Monitor').category, 'Job Vacancies');
  assert.equal(classify('Christmas bonanza discounts for Nigerian students', 'Limited-time student offers and promo deals.', 'Christmas Bonanza Monitor').category, 'Deals & Bonanzas');
  assert.equal(classify('AI coding challenge opens for university students', 'Build a prototype using machine learning.', 'Unknown Publisher').category, 'Tech');
  assert.equal(classify('Coding challenge for student developers', 'Build a working prototype.', 'Unknown Publisher').category, 'Tech');
  assert.equal(classify('Amazon ElastiCache now supports Valkey 9.2', 'The AWS service update is available to developers.', "AWS What's New"), null);
  assert.equal(classify('Software developer internship programme opens', 'Applications are invited from engineering students.', 'Africa Tech Jobs Monitor').category, 'Tech');
});


test('Phase 5 extracts grant, scholarship, hackathon and event intelligence without inventing missing fields', () => {
 const grant = extractStructuredOpportunity({
  category: 'Grant',
  title: 'Youth Enterprise Grant by Acme Foundation',
  description: 'Funding of ₦2,500,000 for eligible agribusiness startups. Applications are open to registered Nigerian businesses. Covers equipment and training.'
 });
 assert.equal(grant.grantProvider, 'Acme Foundation');
 assert.match(grant.grantAmount, /₦2,500,000/);
 assert.match(grant.grantCoverage, /equipment and training/i);
 assert.equal(grant.grantIndustry, 'Agriculture');
 assert.match(grant.eligibilityText, /eligible/i);
 const scholarship = extractStructuredOpportunity({
  category: 'Scholarships & Grants',
  title: 'Global Scholars Fellowship',
  description: 'Fully funded tuition and accommodation. Applicants must be undergraduate students.'
 });
 assert.match(scholarship.grantCoverage, /Fully funded|tuition/i);
 assert.match(scholarship.eligibilityText, /Applicants must/i);
 const hackathon = extractStructuredOpportunity({
  category: 'Tech',
  title: 'Lagos AI Hackathon',
  description: 'Hosted by Acme Labs. Online event. Prize pool: $10,000. Theme: responsible AI for education.'
 });
 assert.equal(hackathon.eventOrganiser, 'Acme Labs');
 assert.equal(hackathon.eventLocation, 'Lagos State, Nigeria');
 assert.equal(hackathon.eventMode, 'Online');
 assert.match(hackathon.competitionPrize, /10,000/);
 assert.equal(hackathon.competitionTheme, 'responsible AI for education');
 const event = extractStructuredOpportunity({
  category: 'Events & Programmes',
  title: 'FUNAAB Career Fair',
  description: 'Organised by Career Services. Hybrid event in Ogun State.'
 });
 assert.equal(event.eventOrganiser, 'Career Services');
 assert.equal(event.eventMode, 'Hybrid');
 assert.equal(event.eventLocation, 'Ogun State, Nigeria');
 const unknown = extractStructuredOpportunity({category:'Grant',title:'Funding opportunity',description:'Details will be announced later.'});
 assert.equal(unknown.grantProvider, null);
 assert.equal(unknown.grantAmount, null);
 assert.equal(unknown.grantCoverage, null);
});


test('Phase 5 feed-quality gate rejects generic politics, sports, crime, product news and closed awards', () => {
 assert.equal(classify('Tinubu support group gives money to elderly in Adamawa', 'The group distributed cash and food to party members.'), null);
 assert.equal(classify('NFF throws weight behind Nigeria Pitch Awards', 'Organisers announce the date for the next edition.'), null);
 assert.equal(classify('Robbers hack truck driver to death in Lagos', 'Police are investigating.'), null);
 assert.equal(classify('Amazon EC2 G7 instances now available in AWS GovCloud', 'A new cloud service release.'), null);
 assert.equal(classify('The Future of Online Casino Entertainment: Trends to Watch', 'Technology is changing online games.'), null);
 assert.equal(classify('Court dismisses suit, awards N30m costs', 'A judge delivered a ruling.'), null);
 assert.equal(classify('250 Osun elderly receive ₦50m First Lady grant', 'Cash gifts were distributed.'), null);
});

test('Phase 5 feed-quality gate retains actionable student and founder opportunities', () => {
 assert.equal(classify('2027 Commonwealth Youth Awards for Excellence in Development Work', 'Applications are open to young leaders across Africa.').category, 'Competitions');
 assert.equal(classify('AI hackathon invites student developers', 'Registration is now open to university students.').category, 'Tech');
 assert.equal(classify('Fully funded scholarship opens for undergraduates', 'Applications are open to Nigerian students.').category, 'Scholarships & Grants');
 assert.equal(classify('Small business grant applications open for startups', 'Entrepreneurs can apply for seed funding.').category, 'Grant');
 assert.equal(classify('Graduate trainee vacancy opens in Lagos', 'Applications are invited from recent graduates.').category, 'Job Vacancies');
 assert.equal(classify('FUNAAB announces upcoming student career fair', 'Registration is open to undergraduates.').category, 'Events & Programmes');
});


test('Education feed hard-stops crime, unrelated business and political-current-affairs headlines', () => {
 assert.equal(classify('Enugu assembly passes bill renaming state university', 'The assembly approved a new bill.'), null);
 assert.equal(classify('Kano man gets six months jail term', 'A court convicted the suspect.'), null);
 assert.equal(classify('Cyber Crime Unit uncovers sextortion syndicate involving university students', 'Police arrested suspects.'), null);
 assert.equal(classify('Small pipes could be a big business if Autofac can automate it', 'A startup business profile.'), null);
 assert.equal(classify('Mbah doubles down on Nsukka designation as special development area', 'A political announcement.'), null);
});


test('article image recovery extracts JSON-LD, link image_src and lazy-loaded publisher images safely', () => {
  assert.equal(
    extractArticleImage('<script type="application/ld+json">{"@type":"NewsArticle","image":{"url":"https://publisher.example/media/story.jpg"}}</script>', 'https://publisher.example/story/'),
    'https://publisher.example/media/story.jpg'
  );
  assert.equal(
    extractArticleImage('<link href="/media/cover.webp" rel="image_src">', 'https://publisher.example/story/'),
    'https://publisher.example/media/cover.webp'
  );
  assert.equal(
    extractArticleImage('<meta content="/media/cover.jpg" property="og:image"><img data-srcset="/media/small.jpg 320w, /media/large.jpg 1200w">', 'https://publisher.example/story/'),
    'https://publisher.example/media/cover.jpg'
  );
  assert.equal(
    extractArticleImage('<meta property="og:image" content="http://insecure.example/image.jpg">', 'https://publisher.example/story/'),
    ''
  );
});


test('image metadata parser matches exact attributes and rejects lookalike data attributes', () => {
  assert.equal(
    extractArticleImage('<meta data-property="og:image" content="https://evil.example/not-meta.jpg">', 'https://publisher.example/story/'),
    ''
  );
  assert.equal(
    extractArticleImage('<img data-srcset="/images/small.jpg 320w, /images/large.jpg 1200w">', 'https://publisher.example/story/'),
    'https://publisher.example/images/large.jpg'
  );
});


test('missing announcement image recovery processes a larger bounded batch each collector cycle', async () => {
  const sync = await read('src/handlers/community-news.mjs');
  assert.match(sync, /const batchSize = 8/);
  assert.match(sync, /Array\.from\(\{ length: 6 \}/);
});


test('Google News feeds receive a safe Bing News RSS fallback URL', () => {
  assert.equal(
    alternateNewsFeedUrl('https://news.google.com/rss/search?q=site%3Afunaab.edu.ng+scholarship&hl=en-NG&gl=NG&ceid=NG:en'),
    'https://www.bing.com/news/search?q=site%3Afunaab.edu.ng%20scholarship&format=rss'
  );
  assert.equal(alternateNewsFeedUrl('https://example.com/feed.xml'), '');
  assert.equal(alternateNewsFeedUrl('http://news.google.com/rss/search?q=student'), '');
  assert.equal(alternateNewsFeedUrl('https://news.google.com/rss/topstories'), '');
});

test('collector fallback only accepts HTTPS article links from alternate RSS providers', async () => {
  const source = await read('src/handlers/community-news.mjs');
  assert.ok(source.includes("alternateNewsFeedUrl(source.url)"));
  assert.match(source, /Bing News RSS/);
  assert.match(source, /allowExternalLinks: true/);
  assert.match(source, /protocol !== "https:"/);
});


test('Google News wrapper pages resolve canonical publisher articles safely', () => {
  assert.equal(
    extractCanonicalArticleUrl('<link rel="canonical" href="https://publisher.example/scholarships/2027/"><meta property="og:url" content="https://news.google.com/articles/example">', 'https://news.google.com/rss/articles/example'),
    'https://publisher.example/scholarships/2027/'
  );
  assert.equal(
    extractCanonicalArticleUrl('<link rel="canonical" href="http://publisher.example/story">', 'https://news.google.com/rss/articles/example'),
    ''
  );
  assert.equal(
    extractCanonicalArticleUrl('<link rel="canonical" href="https://news.google.com/articles/example">', 'https://news.google.com/rss/articles/example'),
    ''
  );
});

test('all due active pending sources receive bounded health probes without auto-verification or ingestion', async () => {
  const source = await read('src/handlers/community-news.mjs');
  assert.match(source, /async function probePendingSources\(env, maxChecks = 3\)/);
  assert.ok(source.includes('verification_status: "eq.pending"'));
  assert.ok(source.includes('pendingSourceProbeDelayMs(row.last_http_status, row.name)'));
  assert.ok(source.includes('last_items_found: entries.length'));
  assert.ok(source.includes('const pendingSourceProbes = await probePendingSources(env, 3)'));
  assert.ok(!source.includes('patch.verification_status'));
  assert.ok(!source.includes('probePendingGitHubBlog'));
});

test('collector lease migration marks stale runs before lease expiry', async () => {
  const migration = await read('supabase/migrations/20261219021000_prime_community_collector_lease_recovery_order.sql');
  assert.match(leaseRecoveryMigration, /interval '11 minutes'/);
  assert.match(leaseRecoveryMigration, /interval '10 minutes'/);
});


test('GitHub Blog Atom entries accept only the trusted github.blog/github.com publisher family', () => {
  const entries = parseFeed(
    '<feed><entry><title>GitHub developer update</title><link rel="alternate" href="http://github.com/blog/2026/update"/></entry></feed>',
    { id: 'github-blog', name: 'GitHub Blog', host: 'github.blog', url: 'https://github.blog/all.atom', tier: 'official' }
  );
  assert.equal(entries.length, 1);
  assert.equal(entries[0].sourceUrl, 'https://github.com/blog/2026/update');
  assert.equal(validSourceUrl('https://unrelated.example/story', 'github.blog', false), '');
});


test('parseFeed handles namespace-prefixed Atom feed and entry tags', () => {
  const entries = parseFeed(
    '<atom:feed xmlns:atom="http://www.w3.org/2005/Atom"><atom:entry><atom:title>GitHub Copilot developer update</atom:title><atom:link rel="alternate" href="https://github.blog/changelog/copilot-update/"/><atom:updated>2026-12-19T09:00:00Z</atom:updated></atom:entry></atom:feed>',
    { id: 'github-blog', name: 'GitHub Blog', host: 'github.com', url: 'https://github.com/blog/all.atom', tier: 'official' }
  );
  assert.equal(entries.length, 1);
  assert.equal(entries[0].sourceUrl, 'https://github.blog/changelog/copilot-update/');
  assert.equal(entries[0].title, 'GitHub Copilot developer update');
});


test('Grants.gov Search2 adapter converts official API results into safe opportunity entries', async () => {
  const originalFetch = globalThis.fetch;
  let requestUrl = '';
  let requestOptions = null;
  globalThis.fetch = async (url, options) => {
    requestUrl = String(url);
    requestOptions = options;
    return new Response(JSON.stringify({
      errorcode: 0,
      data: {
        oppHits: [{
          id: '363971',
          number: 'HHS-2027-ACL-NIDILRR-IFDV-0304',
          title: 'Field Initiated Projects Program (Development)',
          agencyName: 'Department of Health and Human Services',
          openDate: '12/10/2026',
          closeDate: '02/08/2027',
          oppStatus: 'posted'
        }]
      }
    }), { status: 200, headers: { 'content-type': 'application/json' } });
  };
  try {
    const source = { id: 'grants-gov', name: 'Grants.gov Federal Opportunities', host: 'api.grants.gov', tier: 'official', sourceVerified: false };
    const entries = await fetchGrantsGovOpportunities(source);
    assert.equal(requestUrl, 'https://api.grants.gov/v1/api/search2');
    assert.equal(requestOptions.method, 'POST');
    assert.equal(JSON.parse(requestOptions.body).oppStatuses, 'forecasted|posted');
    assert.equal(source.httpStatus, 200);
    assert.equal(entries.length, 1);
    assert.equal(entries[0].sourceUrl, 'https://www.grants.gov/search-results-detail/363971');
    assert.ok(entries[0].description.includes("Closing date: 02/08/2027"));
    assert.equal(entries[0].sourceVerified, false);
  } finally {
    globalThis.fetch = originalFetch;
  }
});


test('503 source failures use outage-aware backoff and do not hammer Grants.gov maintenance', () => {
  assert.equal(sourceRetryDelayMs('HTTP 503', 'Grants.gov Federal Opportunities'), 6 * 60 * 60 * 1000);
  assert.equal(sourceRetryDelayMs('HTTP 503', 'GitHub Blog'), 60 * 60 * 1000);
  assert.equal(sourceRetryDelayMs('HTTP 429', 'GitHub Blog'), 30 * 60 * 1000);
  assert.equal(sourceRetryDelayMs('network timeout', 'GitHub Blog'), 10 * 60 * 1000);
  assert.equal(sourceRetryDelayMs('The operation was aborted due to timeout', 'Jobberman Nigeria Jobs Monitor', 429), 30 * 60 * 1000);
  assert.equal(sourceRetryDelayMs('The operation was aborted due to timeout', 'GitHub Blog', 503), 60 * 60 * 1000);
  assert.equal(sourceRetryDelayMs('The operation was aborted due to timeout', 'Grants.gov Federal Opportunities', 503), 6 * 60 * 60 * 1000);
  assert.equal(pendingSourceProbeDelayMs(503, 'Grants.gov Federal Opportunities'), 6 * 60 * 60 * 1000);
  assert.equal(pendingSourceProbeDelayMs(503, 'GitHub Blog'), 60 * 60 * 1000);
  assert.equal(pendingSourceProbeDelayMs(429, 'GitHub Blog'), 30 * 60 * 1000);
  assert.equal(pendingSourceProbeDelayMs(200, 'GitHub Blog'), 15 * 60 * 1000);
});

test('pending source probes preserve the pending state and apply safe aggregator link rules', async () => {
  const source = await read('src/handlers/community-news.mjs');
  assert.ok(source.includes('sourceVerified: false'));
  assert.ok(source.includes('host === "news.google.com"'));
  assert.ok(source.includes('host === "bing.com"'));
  assert.ok(!source.includes('patch.verification_status'));
});


test('Google News RSS parser failures trigger the alternate Bing News feed', async () => {
  const source = await read('src/handlers/community-news.mjs');
  assert.ok(source.includes('no safe HTTPS article links could be parsed'));
  assert.ok(source.includes('alternateNewsFeedUrl(source.url)'));
  assert.ok(source.includes('allowExternalLinks: true'));
});


test('Google News unsafe-wrapper parser failures retry Bing RSS and record fallback status', async () => {
  const originalFetch = globalThis.fetch;
  const requested = [];
  globalThis.fetch = async (url) => {
    requested.push(String(url));
    if (requested.length === 1) {
      return new Response(
        '<rss><channel><item><title>Student opportunity update</title><link>javascript:alert(1)</link><pubDate>Sat, 19 Dec 2026 10:00:00 GMT</pubDate></item></channel></rss>',
        { status: 200, headers: { 'content-type': 'application/rss+xml' } }
      );
    }
    return new Response(
      '<rss><channel><item><title>Student opportunity update</title><link>https://publisher.example/opportunity</link><description>Applications are open.</description><pubDate>Sat, 19 Dec 2026 10:00:00 GMT</pubDate></item></channel></rss>',
      { status: 200, headers: { 'content-type': 'application/rss+xml' } }
    );
  };
  try {
    const source = {
      id: 'google-news-test',
      name: 'Nigeria Nationwide Jobs Monitor',
      url: 'https://news.google.com/rss/search?q=student+jobs&hl=en-NG',
      host: 'news.google.com',
      allowExternalLinks: true,
      tier: 'publisher',
      sourceVerified: true
    };
    const entries = await fetchFeed(source);
    assert.equal(requested.length, 2);
    assert.match(requested[1], /^https:\/\/www\.bing\.com\/news\/search\?/);
    assert.equal(source.httpStatus, 200);
    assert.equal(source.providerFallback, 'Bing News RSS');
    assert.equal(entries.length, 1);
    assert.equal(entries[0].sourceUrl, 'https://publisher.example/opportunity');
  } finally {
    globalThis.fetch = originalFetch;
  }
});


test('failed Bing fallback preserves the actual upstream HTTP status', async () => {
  const originalFetch = globalThis.fetch;
  const requested = [];
  globalThis.fetch = async (url) => {
    requested.push(String(url));
    if (requested.length === 1) {
      return new Response(
        '<rss><channel><item><title>Student opportunity update</title><link>javascript:alert(1)</link></item></channel></rss>',
        { status: 200, headers: { 'content-type': 'application/rss+xml' } }
      );
    }
    return new Response('temporarily unavailable', { status: 503 });
  };
  try {
    const source = {
      id: 'google-news-fallback-failure-test',
      name: 'NYSC',
      url: 'https://news.google.com/rss/search?q=NYSC+Nigeria&hl=en-NG',
      host: 'news.google.com',
      allowExternalLinks: true,
      tier: 'publisher',
      sourceVerified: true
    };
    await assert.rejects(fetchFeed(source), /HTTP 503/);
    assert.equal(requested.length, 2);
    assert.match(requested[1], /^https:\/\/www\.bing\.com\/news\/search\?/);
    assert.equal(source.httpStatus, 503);
  } finally {
    globalThis.fetch = originalFetch;
  }
});
