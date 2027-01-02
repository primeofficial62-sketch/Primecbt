import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const admin=await readFile(new URL('../api/admin.js',import.meta.url),'utf8');
const page=await readFile(new URL('../admin/academic-content.html',import.meta.url),'utf8');
const migration=await readFile(new URL('../turso/migrations/0004_academic_admin_audit.sql',import.meta.url),'utf8');
const extraction=await readFile(new URL('../api/academic-topic-extraction.js',import.meta.url),'utf8');

test('Turso academic records are restricted to the main administrator session',()=>{
  for(const action of ['turso_academic_records','turso_academic_save','turso_academic_publish_set','turso_academic_r2_inventory','turso_academic_extract_draft_topics']){
    const start=admin.indexOf('async '+action+'(');
    assert.notEqual(start,-1,action+' action exists');
    const block=admin.slice(start,start+900);
    assert.match(block,/requireAuth\(req\)/);
    assert.match(block,/requireMain\(actor\)/);
  }
  assert.match(admin,/turso_academic_records','turso_academic_save','turso_academic_publish_set','turso_academic_r2_inventory','turso_academic_extract_draft_topics/);
});

test('Turso academic editor uses an allowlist and parameterized record values',()=>{
  assert.match(admin,/const schemas=\{/);
  assert.match(admin,/course_topics:\['course_id','title','description','sort_order','status','metadata_json'\]/);
  assert.match(admin,/topic_subtopics:\['topic_id','title','description','sort_order','status'\]/);
  assert.match(admin,/question_set_items:\['question_set_id','question_id','sort_order','marks'\]/);
  assert.match(admin,/INSERT INTO academic_admin_audit/);
  assert.match(admin,/bucket\.list\(\{prefix:'course-materials\//);
  assert.match(admin,/client\.transaction\('write'\)/);
});

test('New courses, topics, subtopics, question sets and questions start in draft or inactive state',()=>{
  assert.match(admin,/if\(table==='courses'&&!\('status'in values\)\)values\.status='inactive'/);
  assert.match(admin,/if\(table==='course_topics'&&!\('status'in values\)\)values\.status='draft'/);
  assert.match(admin,/if\(table==='topic_subtopics'&&!\('status'in values\)\)values\.status='draft'/);
  assert.match(admin,/if\(table==='question_sets'&&!\('status'in values\)\)values\.status='draft'/);
  assert.match(admin,/if\(table==='questions'&&!\('status'in values\)\)values\.status='draft'/);
});

test('Question-set publishing validates answer keys, options and same-course published topic',()=>{
  assert.match(admin,/question set topic must be published in the same course/);
  assert.match(admin,/Every question needs a verified correct answer before publishing/);
  assert.match(admin,/at least two options and a matching answer key/);
  assert.match(admin,/UPDATE questions SET status='published'/);
  assert.match(admin,/UPDATE question_sets SET status='published',question_count=/);
});

test('Academic admin audit migration creates indexed immutable history records',()=>{
  assert.match(migration,/CREATE TABLE IF NOT EXISTS academic_admin_audit/);
  assert.match(migration,/idx_academic_admin_audit_record/);
  assert.match(migration,/idx_academic_admin_audit_actor/);
});

test('Academic Content Manager exposes the Turso academic record workflows',()=>{
  for(const type of ['courses','course_offerings','course_topics','topic_subtopics','question_sets','questions','question_options','question_set_items','course_materials','institutions','faculties','departments','programmes','academic_levels'])assert.ok(page.includes('value="'+type+'"'),type+' editor');
  assert.match(page,/turso_academic_records/);
  assert.match(page,/turso_academic_save/);
  assert.match(page,/turso_academic_publish_set/);
  assert.match(page,/turso_academic_r2_inventory/);
  assert.match(page,/turso_academic_extract_draft_topics/);
  assert.match(page,/Extract draft topics from linked PDFs/);
  assert.match(page,/Register as pending review/);
  assert.match(page,/Verify R2 & approve material/);
  assert.match(page,/turso_academic_save/);
});

test('Student academic course identities are read from D1 and academic offerings/topics from Turso',async()=>{
  const academic=await readFile(new URL('../src/handlers/academic-courses.mjs',import.meta.url),'utf8');
  assert.match(academic,/async function d1All\(env, sql, args = \[\]\)/);
  assert.match(academic,/const courseRows = await d1All\(env/);
  assert.match(academic,/const allRows = await d1All\(env/);
  assert.match(academic,/FROM courses c LEFT JOIN institutions i ON i\.id=c\.institution_id/);
  assert.match(academic,/FROM course_topics t LEFT JOIN eligible_questions eq/);
  assert.match(academic,/FROM course_offerings co/);
  assert.match(academic,/Course visibility is independent of student profile completion/);
  assert.match(academic,/return new Set\(courseIds\.map\(String\)\)/);
});

test('Academic directory and course records are mirrored into D1 for student profiles and selections',()=>{
  assert.match(admin,/directoryMirror=\{/);
  for(const table of ['institutions','faculties','departments','programmes','academic_levels','courses'])assert.ok(admin.includes(table+':{select:'),table+' mirror');
  assert.match(admin,/req\.workerEnv&&req\.workerEnv\.DB/);
  assert.match(admin,/INSERT INTO courses\(id,institution_id,department_id,course_code,title/);
  assert.match(admin,/INSERT INTO academic_levels\(id,institution_id,name,sort_order\)/);
  assert.match(admin,/INSERT OR IGNORE INTO academic_levels\(id,institution_id,level_code,level_name,sort_order\)/);
});

test('D1 academic-level migration seeds all six levels for every institution without replacing IDs',async()=>{
  const migration=await readFile(new URL('../migrations/0025_seed_six_academic_levels_for_all_institutions.sql',import.meta.url),'utf8');
  for(const level of ['100','200','300','400','500','600'])assert.ok(migration.includes("'"+level+" Level'"));
  assert.match(migration,/INSERT OR IGNORE INTO academic_levels/);
  assert.match(migration,/WHERE NOT EXISTS/);
  assert.match(admin,/ON CONFLICT\(institution_id,name\) DO UPDATE SET sort_order=excluded\.sort_order/);
});

test('R2 material approval rejects duplicate records and changed object ETags',()=>{
  assert.match(admin,/Duplicate R2 files cannot be published/);
  assert.match(admin,/The R2 PDF changed since it was registered/);
  assert.match(admin,/bucket\.head\(key\)/);
});


test('R2 topic extraction only considers linked pending-review PDFs and inserts draft-only records',()=>{
  assert.match(extraction,/m\.status='pending_review' AND m\.course_id IS NOT NULL/);
  assert.ok(extraction.includes("storage_key LIKE 'course-materials/%.pdf'"));
  assert.ok(extraction.includes("VALUES (?,?,?,?,?,'draft',?)"));
  assert.ok(extraction.includes("VALUES (?,?,?,?,?,'draft')"));
  assert.match(extraction,/INSERT INTO course_topics/);
  assert.match(extraction,/INSERT INTO topic_subtopics/);
  assert.doesNotMatch(extraction,/status='published'/);
  assert.match(admin,/turso_academic_extract_draft_topics/);
});
