import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
const read = (path) => readFile(new URL('../' + path, import.meta.url), 'utf8');
test('proxy allows exact additional publisher hosts and retains HTTPS and redirect checks', async () => {
 const s=await read('src/handlers/community-news.mjs');
 assert.match(s,/"global\\.ariseplay\\.com"/); assert.match(s,/"c76c7bbc41\\.mjedge\\.net"/);
 assert.match(s,/IMAGE_CDN_EXACT_HOSTS\\.has\\(value\\)/); assert.match(s,/target\\.protocol !== "https:"/);
 assert.match(s,/Image redirect host is not approved/); assert.match(s,/8 \\* 1024 \\* 1024/);
});
test('feed cards render a branded fallback for missing or failed thumbnails', async () => {
 const s=await read('community.js'),c=await read('community.css');
 assert.match(s,/function communityImageFallback\\(title\\)/); assert.match(s,/function mountCommunityThumbnail\\(frame,imageUrl,title\\)/);
 assert.match(s,/if\\(!triedDirect&&imageUrl\\)/); assert.match(s,/showFallback\\(\\)/);
 assert.match(s,/else media\\.append\\(communityImageFallback\\(item\\.title\\)\\)/); assert.match(c,/\\.community-image-fallback/);
});
test('full reader retries once and displays fallback for missing or failed images', async () => {
 const s=await read('community-read.js'); assert.match(s,/community-reader-media-frame/);
 assert.match(s,/let triedDirect=false/); assert.match(s,/readerFallback\\(\\)/); assert.match(s,/else readerFallback\\(\\)/);
});
test('media asset URLs are versioned for mobile cache refresh', async () => {
 const f=await read('community.html'),r=await read('community-read.html');
 assert.match(f,/community\\.js\\?v=20261224-media-reliability-1/);
 assert.match(r,/community-read\\.js\\?v=20261224-media-reliability-1/);
 assert.match(r,/community\\.css\\?v=20261224-media-reliability-1/);
});
