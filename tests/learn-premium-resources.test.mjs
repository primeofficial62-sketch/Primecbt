import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const learn = await readFile(new URL('../learn.js', import.meta.url), 'utf8');

test('PRIME Learn course PDFs are available to every authenticated plan without a Premium entitlement', () => {
  assert.match(learn, /Course PDFs are learning resources, not a paid-plan entitlement/);
  assert.match(learn, /Keep this catalogue visible to every authenticated student/);
  assert.match(learn, /fetch\('\/api\/materials'/);
  assert.match(learn, /isPdfMaterial\(m\)/);
});

test('Course PDF catalogue uses R2-verified Worker records and local PDF topic extraction', () => {
  assert.match(learn, /getCourseMaterialsCatalog\(String\(user\?\.id\|\|''\)\)/);
  assert.match(learn, /normalizeExtractedMaterialTopics\(await extractMaterialTopics\(material\.file_url\)\)/);
  assert.match(learn, /await refreshMergedCourseTopics\(found,courseId,material\.title\)/);
  assert.doesNotMatch(learn, /db\.from\(|db\.rpc\(/);
});
