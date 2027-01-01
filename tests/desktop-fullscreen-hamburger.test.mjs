import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const pages = await Promise.all(['cbt.html','results.html','pdf-reader.html','premium.html'].map(path => readFile(new URL('../'+path, import.meta.url), 'utf8')));
const standardSections = await Promise.all(['practice-history.html','leaderboard.html','notification.html'].map(path => readFile(new URL('../'+path, import.meta.url), 'utf8')));

test('Full-screen CBT, results, PDF Reader and Premium have desktop hamburger only', () => {
  for (const page of pages) {
    assert.match(page, /data-bottom-nav="off"/);
    assert.match(page, /nav\.css\?v=20270101-navigation-auth-fix-v3/);
    assert.match(page, /nav\.js\?v=20270101-navigation-auth-fix-v3/);
  }
});

test('Practice History, Leaderboard and Notifications use the shared responsive navigation', () => {
  for (const page of standardSections) {
    assert.match(page, /nav\.css\?v=20270101-navigation-auth-fix-v3/);
    assert.match(page, /nav\.js\?v=20270101-navigation-auth-fix-v3/);
  }
});
