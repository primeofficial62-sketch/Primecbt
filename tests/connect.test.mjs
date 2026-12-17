import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (path) => readFileSync(new URL('../' + path, import.meta.url), 'utf8');

test('Connect is a top-level Community space, separate from Announcements', () => {
  const html = read('community.html');
  assert.match(html, /id="announcementsSpaceTab"/);
  assert.match(html, /id="connectSpaceTab"/);
  assert.match(html, /id="connectRoot"/);
  assert.match(html, /connect\.js\?v=/);
  assert.match(html, /connect\.css\?v=/);
});

test('Connect client code parses and implements the people, group and DM views', () => {
  const source = read('connect.js');
  assert.doesNotThrow(() => new Function(source));
  for (const marker of ['prime_community_student_directory','connect_groups','connect_group_messages','from(\'messages\')','connectPeopleRow','connectChatView']) {
    assert.ok(source.includes(marker), 'Missing Connect feature marker: ' + marker);
  }
});

test('People row is horizontally swipeable without forcing page width', () => {
  const css = read('connect.css');
  assert.match(css, /\.connect-people-viewport[\s\S]*?overflow-x:auto/);
  assert.match(css, /scroll-snap-type:x proximity/);
  assert.match(css, /min-width:0/);
  assert.match(css, /-webkit-overflow-scrolling:touch/);
});

test('Main admin can manage group names, descriptions, icons and visibility', () => {
  const admin = read('admin/admin.html');
  const api = read('api/admin.js');
  assert.ok(admin.includes("id:'connectgroups'"));
  assert.ok(admin.includes("key:'cover_image_url',label:'Group icon',type:'image_upload'"));
  assert.ok(api.includes('connect_groups: { cols:'));
  assert.ok(api.includes("connect_groups:'connectgroups'"));
  assert.ok(api.includes("'connectgroups_add'"));
});

test('Legacy Connect URL opens the new Community Connect tab', () => {
  const html = read('connect.html');
  assert.match(html, /community\.html\?tab=connect/);
  assert.doesNotMatch(html, /url=home\.html/);
});
