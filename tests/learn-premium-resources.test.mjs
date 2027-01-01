import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const learn = await readFile(new URL('../learn.js', import.meta.url), 'utf8');
const admin = await readFile(new URL('../admin/admin.html', import.meta.url), 'utf8');

test('PRIME Learn course PDFs are available to every authenticated plan without a Premium entitlement', () => {
  assert.doesNotMatch(learn, /prime_premium_feature_allowed[\s\S]{0,300}learn_study_resources/);
  assert.match(learn, /Course PDFs are learning resources, not a paid-plan entitlement/);
  assert.match(learn, /Keep this catalogue visible to every authenticated student/);
  assert.match(learn, /Show every course PDF to every authenticated student/);
});

test('Course PDF catalogue loads without a plan gate and includes supported material URLs', () => {
  assert.match(learn, /getCourseMaterialsCatalog\(ownerId\)/);
  assert.match(learn, /isPdfMaterial\(m\)/);
  assert.match(learn, /get_course_topics_catalog/);
  assert.match(learn, /return valid\.slice\(0,120\)/);
  assert.ok(learn.includes("fetch('/api/materials'"));
  assert.ok(learn.includes("fetch('/api/materials'"));
  assert.doesNotMatch(learn, /if\(!learnResourcesAllowed\)\{renderCoursePdfMaterials\(\);return;\}/);
});

test('Study resource feature is no longer listed as an unwired Premium control', () => {
  assert.match(admin, /PREMIUM_UNWIRED_FEATURES = \[\]/);
  assert.doesNotMatch(admin, /PREMIUM_UNWIRED_FEATURES = \['[^']*learn_study_resources/);
});
