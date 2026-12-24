import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
const read = (path) => readFile(new URL('../' + path, import.meta.url), 'utf8');

test('Community redesign includes compact Feed, Connect, Explore and Saved spaces', async () => {
 const html=await read('community.html'),js=await read('community-redesign.js'),css=await read('community.css');
 assert.match(html,/id="announcementsSpaceTab"/);
 assert.match(html,/id="connectSpaceTab"/);
 assert.match(html,/id="communityProfileShortcut"/);
 assert.match(html,/community-redesign\.js\?v=/);
 for(const marker of ['primeExploreSpaceTab','primeSavedSpaceTab','primeExplorePanel','primeMemberComposer'])assert.ok(js.includes(marker),'Missing '+marker);
 assert.doesNotMatch(js,/primeStories|publishStory|loadStories/);
 assert.doesNotMatch(css,/prime-stories-section|prime-story-viewer/);
 assert.match(css,/\.prime-redesign-backdrop\[hidden\]\{display:none!important\}/);
 assert.match(js,/function profileAvatarUrl\(p\)/);
 for(const field of ['avatar_url','photo_url','image_url','profile_image','picture'])assert.ok(js.includes(field),'Missing profile avatar field '+field);
 assert.match(js,/storage\.from\('avatars'\)\.getPublicUrl/);
 assert.match(js,/paintAvatar\(\$\('communityProfileShortcut'\),avatarUrl/);
 assert.match(css,/grid-template-columns:repeat\(4,minmax\(0,1fr\)\)/);
});

test('Student posts have scoped visibility, media storage, likes, comments and saves', async () => {
 const sql=await read('supabase/migrations/20261224120000_prime_community_stories_and_student_feed.sql');
 for(const marker of ['community_member_posts','community_member_post_likes','community_member_post_comments','community_member_post_saves','community-member-media'])assert.ok(sql.includes(marker));
 assert.match(sql,/school_id=\(select school_id from public\.profiles/);
});

test('Community redesign client script parses and exposes student feed actions', async () => {
 const js=await read('community-redesign.js');
 assert.doesNotThrow(()=>new Function(js));
 for(const marker of ['publishPost','loadMemberPosts','toggleMemberComments','community_member_post_likes'])assert.ok(js.includes(marker));
});

test('Connect includes joined groups, private messages and public group discovery', async () => {
 const html=await read('community.html'),js=await read('connect.js');
 for(const id of ['connectGroupsTab','connectMessagesTab','connectDiscoverTab','connectDiscoverSection'])assert.ok(html.includes(id),'Missing '+id);
 assert.ok(js.includes('loadDiscoverGroups'));
 assert.ok(js.includes("db.from('connect_group_members').insert({group_id:g.id,user_id:me.id})"));
});
