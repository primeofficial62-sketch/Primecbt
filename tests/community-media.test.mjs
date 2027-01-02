import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
const read = (path) => readFile(new URL('../' + path, import.meta.url), 'utf8');

test('proxy permits exact observed publisher hosts while retaining HTTPS and redirect checks', async () => {
 const s=await read('src/handlers/community-news.mjs');
 assert.ok(s.includes('"global.ariseplay.com"'));
 assert.ok(s.includes('"c76c7bbc41.mjedge.net"'));
 assert.ok(s.includes('IMAGE_CDN_EXACT_HOSTS.has(value)'));
 assert.ok(s.includes('target.protocol !== "https:"'));
 assert.ok(s.includes('Image redirect host is not approved'));
 assert.ok(s.includes('8 * 1024 * 1024'));
});

test('feed cards render a branded fallback for missing or failed thumbnails', async () => {
 const s=await read('community.js'),c=await read('community.css');
 assert.ok(s.includes('function communityImageFallback(title)'));
 assert.ok(s.includes('function mountCommunityThumbnail(frame,imageUrl,title)'));
 assert.ok(s.includes('if(!triedDirect&&imageUrl)'));
 assert.ok(s.includes('showFallback()'));
 assert.ok(s.includes('else media.append(communityImageFallback(item.title))'));
 assert.ok(c.includes('.community-media-frame'));
 assert.ok(c.includes('.community-image-fallback'));
});

test('full reader retries once and displays fallback for missing or failed images', async () => {
 const s=await read('community-read.js');
 assert.ok(s.includes('community-reader-media-frame'));
 assert.ok(s.includes('let triedDirect=false'));
 assert.ok(s.includes('readerFallback()'));
 assert.ok(s.includes('else readerFallback()'));
});

test('media scripts parse and asset URLs are versioned for mobile cache refresh', async () => {
 for (const path of ['community.js','community-read.js']) {
  const result=spawnSync(process.execPath,['--check',new URL('../'+path,import.meta.url).pathname],{encoding:'utf8'});
  assert.equal(result.status,0,result.stderr||result.stdout);
 }
 const f=await read('community.html'),r=await read('community-read.html');
 assert.ok(f.includes('community.js?v=20270102-shared-prime-auth-fix'));
 assert.ok(r.includes('community-read.js?v=20261224-media-reliability-1'));
 assert.ok(r.includes('community.css?v=20261224-media-reliability-1'));
});
