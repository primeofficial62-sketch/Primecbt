import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
const read = (path) => readFile(new URL('../' + path, import.meta.url), 'utf8');

test('automatic Community news sync is scheduled and source attribution is rendered', async () => {
 const worker = await read('src/index.mjs');
 const config = await read('wrangler.jsonc');
 const sync = await read('src/handlers/community-news.mjs');
 const migration = await read('supabase/migrations/20261217190000_prime_community_automatic_news.sql');
 const client = await read('community.js');
 assert.match(worker,/runCommunityNewsSync/);
 assert.match(worker,/controller\.cron === "\*\/15 \* \* \* \*"/);
 assert.match(config,/"\*\/15 \* \* \* \*"/);
 assert.match(sync,/myschool\.ng/);
 assert.match(sync,/campusportalng\.com/);
 assert.match(sync,/fmino\.gov\.ng/);
 assert.match(sync,/scholarshipregion\.com/);
 assert.match(sync,/unesco\.org/);
 assert.match(sync,/MAX_AGE_DAYS = 30/);
 assert.match(sync,/source_url/);
 assert.match(sync,/audience_scope: "global"/);
 assert.match(migration,/connect_campus_posts_source_url_uidx/);
 assert.match(client,/source_url/);
 assert.match(client,/application_deadline/);
 assert.match(client,/community-opportunity-meta/);
 assert.match(client,/View original source/);
 assert.match(client,/noopener noreferrer/);
});
