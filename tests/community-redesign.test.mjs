import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
const read = (path) => readFile(new URL('../' + path, import.meta.url), 'utf8');

test('Community redesign includes compact Feed, Connect, Explore and Saved spaces', async () => {
 const html=await read('community.html'),js=await read('community-redesign.js'),css=await read('community.css');
 assert.match(html,/id="announcementsSpaceTab"/);
 assert.match(html,/id="connectSpaceTab"/);\n assert.match(html,/id="communityProfileShortcut"/);
 assert.match(html,/community-redesign\.js\?v=/);
 for(const marker of ['primeExploreSpaceTab','primeSavedSpaceTab','primeStories','primeExplorePanel','primeMemberComposer'])assert.ok(js.includes(marker),'Missing '+marker);
 assert.match(css,/prime-stories-section/);
 assert.match(css,/grid-template-columns:repeat\(4,minmax\(0,1fr\)\)/);
});

test('Stories enforce 24-hour expiry and support official preserved announcements', async () => {
 const sql=await read('supabase/migrations/20261224120000_prime_community_stories_and_student_feed.sql');
 assert.match(sql,/community_stories/);
 assert.match(sql,/interval '24 hours'/);
 assert.match(sql,/is_official/);\n assert.match(sql,/category in \('student','campus','opportunities','academics','tech_skills'\)/);
 assert.match(sql,/community_story_reactions/);
 assert.match(sql,/community_story_replies/);
});

test('Student posts have scoped visibility, media storage, likes, comments and saves', async () => {
 const sql=await read('supabase/migrations/20261224120000_prime_community_stories_and_student_feed.sql');
 for(const marker of ['community_member_posts','community_member_post_likes','community_member_post_comments','community_member_post_saves','community-member-media'])assert.ok(sql.includes(marker));
 assert.match(sql,/school_id=\(select school_id from public\.profiles/);
});

test('Community redesign client script parses and exposes complete story/feed actions', async () => {
 const js=await read('community-redesign.js');
 assert.doesNotThrow(()=>new Function(js));
 for(const marker of ['publishStory','loadStories','publishPost','loadMemberPosts','toggleMemberComments','community_story_views','community_story_reactions'])assert.ok(js.includes(marker));
});

test('Connect includes joined groups, private messages and public group discovery', async () => {
 const html=await read('community.html'),js=await read('connect.js');
 for(const id of ['connectGroupsTab','connectMessagesTab','connectDiscoverTab','connectDiscoverSection'])assert.ok(html.includes(id),'Missing '+id);
 assert.ok(js.includes('loadDiscoverGroups'));
 assert.ok(js.includes("db.from('connect_group_members').insert({group_id:g.id,user_id:me.id})"));
});
