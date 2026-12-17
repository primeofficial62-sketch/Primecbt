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
 assert.match(admin,/wireCommunityImageUpload\(\)/);
 assert.match(admin,/uploadFile\(file,[\s\S]*'community'\)/);
 assert.match(api,/community-media\//);
 assert.match(api,/campus-feed_add/);
 assert.match(r2,/community-media/);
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
 assert.match(readerJs,/connect_campus_events/);
 assert.match(css,/community-post-excerpt/);
 assert.match(css,/community-reader-article/);
 assert.match(html,/community\.js\?v=20261217-opportunity-images-compact-2/);
});
