import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
const read = (path) => readFile(new URL('../' + path, import.meta.url), 'utf8');

test('Community admin publishing uses dropdown categories and direct R2 image uploads', async () => {
 const admin=await read('admin/admin.html');
 const api=await read('api/admin.js');
 const r2=await read('src/handlers/r2-materials.mjs');
 assert.match(admin,/Content category', type: 'select'/);
 assert.match(admin,/Event category', type: 'select'/);
 assert.match(admin,/type: 'image_upload'/);
 assert.match(admin,/type: 'document_upload'/);
 assert.match(admin,/key: 'is_pinned'/);
 assert.match(api,/community-documents\//);
 assert.match(admin,/wireCommunityImageUpload\(\)/);
 assert.match(admin,/wireCommunityDocumentUpload\(\)/);
 assert.match(admin,/community-document/);
 assert.match(admin,/uploadFile\(file,[\s\S]*'community'\)/);
 assert.match(api,/community-media\//);
 assert.match(api,/campus-feed_add/);
 assert.match(r2,/community-media/);
 assert.match(r2,/community-documents/);
 assert.match(r2,/image\/webp/);
 assert.match(r2,/12 \* 1024 \* 1024/);
});

test('Community cards show excerpts and open full reader with scroll restoration', async () => {
 const js=await read('community.js');
 const html=await read('community.html');
 const reader=await read('community-read.html');
 const readerJs=await read('community-read.js');
 const css=await read('community.css');
 assert.match(js,/shortText\(value,max\)/);
 assert.match(js,/shortText\(fullText,220\)/);
 assert.match(js,/community-read\.html\?type=/);
 assert.match(js,/primeCommunityReturn/);
 assert.match(js,/window\.scrollTo/);
 assert.match(reader,/id="readerArticle"/);
 assert.match(readerJs,/eq\('is_published',true\)/);
 assert.match(readerJs,/connect_campus_posts/);
 assert.match(readerJs,/attachment_url/);
 assert.match(readerJs,/Pinned announcement/);
 assert.match(js,/is_pinned/);
 assert.match(js,/community-document-attachment/);
 assert.match(readerJs,/connect_campus_events/);
 assert.match(css,/community-post-excerpt/);
 assert.match(css,/community-reader-article/);
 assert.match(html,/community\.js\?v=20270102-shared-prime-auth-fix/);
});


test('Community post likes persist safely and roll back failed requests', async () => {
 const js=await read('community.js');
 assert.match(js,/async function togglePostLike\(postId,card\)/);
 assert.match(js,/if\(button\)button\.disabled=true/);
 assert.match(js,/connect_campus_post_likes'\)\.insert\(\{post_id:postId,user_id:session\.user\.id\}\)/);
 assert.match(js,/postLikeCounts\.set\(postId,previousCount\);paint\(\)/);
 assert.match(js,/finally\{if\(button\)button\.disabled=false;\}/);
});

test('Community comments support threaded replies, safe sending and comment likes', async () => {
 const js=await read('community.js');
 assert.match(js,/parent_comment_id:wrap\.dataset\.parentId\|\|null/);
 assert.match(js,/order\('created_at',\{ascending:true\}\)/);
 assert.match(js,/async function toggleCommentLike\(commentId,postId,item,likes\)/);
 assert.match(js,/connect_campus_post_comment_likes'\)\.insert\(\{comment_id:commentId,user_id:session\.user\.id\}\)/);
 assert.match(js,/likes\.set\(commentId\+'_count',previousCount\);paint\(\)/);
 assert.match(js,/Comment sent, but the conversation could not refresh/);
});

test('Community comment deletion preserves reply threads as a tombstone', async () => {
 const js=await read('community.js');
 const migration=await read('supabase/migrations/20261217140000_prime_community_threaded_social_interactions.sql');
 assert.match(migration,/add column if not exists deleted_at timestamptz/);
 assert.match(migration,/prime_community_comments_update_own/);
 assert.match(js,/\.update\(\{deleted_at:new Date\(\)\.toISOString\(\)\}\)/);
 assert.match(js,/This comment was deleted\./);
 assert.doesNotMatch(js,/from\('connect_campus_post_comments'\)\s*\.delete\(/);
});

test('Community social interactions refresh from Supabase Realtime', async () => {
 const js=await read('community.js');
 assert.match(js,/table:'connect_campus_post_comments'/);
 assert.match(js,/table:'connect_campus_post_likes'/);
 assert.match(js,/table:'connect_campus_post_comment_likes'/);
});


test('Community Saved bookmarks persist posts and events for the signed-in student', async () => {
 const js=await read('community.js');
 const migration=await read('supabase/migrations/20261218090000_prime_community_saved_network_notifications.sql');
 assert.match(js,/from\('community_saved_items'\)/);
 assert.match(js,/async function loadSavedItems\(/);
 assert.match(js,/async function toggleSavedItem\(/);
 assert.match(js,/currentTab==='saved'\?savedRows/);
 assert.match(migration,/create table if not exists public\.community_saved_items/);
 assert.match(migration,/community_saved_items_add_visible/);
});

test('Community Network supports student discovery and connection requests', async () => {
 const js=await read('community.js');
 const migration=await read('supabase/migrations/20261218090000_prime_community_saved_network_notifications.sql');
 assert.match(js,/prime_community_public_profiles/);
 assert.match(js,/async function loadNetwork\(/);
 assert.match(js,/async function sendConnectionRequest\(/);
 assert.match(js,/async function respondConnection\(/);
 assert.match(js,/async function cancelConnection\(/);
 assert.match(migration,/create table if not exists public\.community_connections/);
 assert.match(migration,/community_connections_recipient_respond/);
});

test('Community activity is delivered through the existing notifications table and notification centre', async () => {
 const js=await read('community.js');
 const html=await read('community.html');
 const page=await read('notification.html');
 const migration=await read('supabase/migrations/20261218090000_prime_community_saved_network_notifications.sql');
 assert.match(migration,/insert into public\.notifications\(user_id,title,body,type,is_read,popup_shown,send_email,action_url\)/);
 assert.match(migration,/prime_community_comment_notification/);
 assert.match(migration,/prime_community_connection_notification/);
 assert.match(js,/table:'notifications',filter:'user_id=eq\.'/);
 assert.match(js,/async function refreshCommunityUnread\(/);
 assert.doesNotMatch(html,/id="openNotifications"/); // Community header notification bell was intentionally removed.
 assert.doesNotMatch(html,/id="notificationDialog"/);
 assert.match(page,/n\.action_url/);
 assert.match(page,/id="nSheetOpen"/);
});


test('Community automatic feed only admits approved student topics and rejects political/general news', async () => {
 const { classify } = await import('../src/handlers/community-news.mjs');
 const category = (title, body) => classify(title, body)?.category ?? null;
 assert.equal(category('Tinubu chases second term as election approaches', 'Political campaign update'), null);
 assert.equal(category('Governor presents state budget', 'Political current affairs'), null);
 assert.equal(category('Bandits abduct residents in Zamfara', 'Security news'), null);
 assert.equal(category('World Learning Youth Ambassadors fully funded programme', 'Applications open for students'), 'Scholarships & Grants');
 assert.equal(category('2027 fully funded scholarship for Nigerian students', 'Applications are open'), 'Scholarships & Grants');
 assert.equal(category('Graduate trainee applications open', 'Entry-level career opportunity'), 'Jobs & Internships');
 assert.equal(category('Africa student hackathon announced', 'Coding competition for university students'), 'Tech');
 assert.equal(category('FUNAAB announces academic calendar', 'Semester registration dates for students'), 'Education News');
 assert.equal(category('Business opinion: market outlook', 'General economic commentary'), null);
});

test('Community automatic collector has no broad newspaper/current-affairs feeds or catch-all category', async () => {
 const source = await read('src/handlers/community-news.mjs');
 for (const url of ['vanguardngr.com/feed','punchng.com/feed','guardian.ng/feed','leadership.ng/feed','championnews.com.ng/feed']) assert.equal(source.includes(url), false);
 assert.match(source,/return null;/);
 assert.doesNotMatch(source,/category: "News & Updates", tags: \["news", "updates", "Nigeria"\]/);
});


test('Community feed hides legacy automatic posts outside approved student topics', async () => {
 const js = await read('community.js');
 assert.ok(js.includes('function isApprovedAutoFeedPost(item)'));
 assert.ok(js.includes('const automated=Boolean(item?.source_url||item?.source_tag||item?.source_verified)'));
 assert.ok(js.includes("FEED_CACHE_PREFIX='prime-community-feed-v4:'"));
 assert.ok(js.includes('saved.posts.filter(isApprovedAutoFeedPost)'));
 assert.ok(js.includes("kind!=='post'||isApprovedAutoFeedPost(item)"));
 assert.ok(js.includes("approved.has(String(item?.category||'').trim().toLowerCase())"));
 assert.ok(js.includes('posts=(postResult.data||[]).filter(isApprovedAutoFeedPost)'));
 assert.ok(js.includes('(pr.data||[]).filter(isApprovedAutoFeedPost).forEach'));
});
