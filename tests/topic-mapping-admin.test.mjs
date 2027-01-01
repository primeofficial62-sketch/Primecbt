import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const admin = await readFile(new URL('../api/admin.js', import.meta.url), 'utf8');
const page = await readFile(new URL('../admin/topic-mapping.html', import.meta.url), 'utf8');
const migration = await readFile(new URL('../turso/migrations/0003_topic_mapping_audit.sql', import.meta.url), 'utf8');

test('topic mapping admin actions require the main admin session and Turso', () => {
  assert.match(admin, /async turso_topic_mapping_catalog\(req, res, b\)[\s\S]*?requireMain\(actor\)/);
  assert.match(admin, /async turso_topic_mapping_assign\(req, res, b\)[\s\S]*?requireMain\(actor\)/);
  assert.match(admin, /turso_topic_mapping_catalog','turso_topic_mapping_assign'/);
  assert.match(admin, /import\('@libsql\/client\/web'\)/);
});

test('topic mapping validates same-course published topics and eligible question sets', () => {
  assert.match(admin, /WHERE id=\? AND course_id=\? AND status IN \('published','draft'\)/);
  assert.match(admin, /WHERE id=\? AND course_id=\? AND status='published'/);
  assert.ok(admin.includes("COALESCE(topic_id,'')=COALESCE(?,'')"));
  assert.match(admin, /topic_mapping_audit/);
});

test('topic mapping writes are auditable and transactional', () => {
  assert.match(admin, /client\.transaction\('write'\)/);
  assert.match(admin, /await tx\.commit\(\)/);
  assert.match(admin, /await tx\.rollback\(\)/);
  assert.match(migration, /CREATE TABLE IF NOT EXISTS topic_mapping_audit/);
  assert.match(migration, /old_topic_id TEXT/);
  assert.match(migration, /new_topic_id TEXT NOT NULL/);
});

test('admin workspace explicitly preserves individual question mappings', () => {
  assert.match(page, /Individual question topic assignments will remain unchanged/);
  assert.match(page, /turso_topic_mapping_catalog/);
  assert.match(page, /turso_topic_mapping_assign/);
});
