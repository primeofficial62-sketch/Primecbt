import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const learn = await readFile(new URL('../learn.js', import.meta.url), 'utf8');
const admin = await readFile(new URL('../admin/admin.html', import.meta.url), 'utf8');

test('PRIME Learn course PDF resources require the central learn_study_resources entitlement', () => {
  assert.match(learn, /prime_premium_feature_allowed/);
  assert.match(learn, /p_feature_key:'learn_study_resources'/);
  assert.match(learn, /learnResourcesAllowed=resourceAccess\.data===true/);
});

test('Study resource access fails closed and blocks the materials query when disabled', () => {
  assert.match(learn, /learnResourcesCheckError=resourceAccess\.error\.message/);
  assert.match(learn, /if\(!learnResourcesAllowed\)\{renderCoursePdfMaterials\(\);return;\}/);
  assert.match(learn, /Course PDF resources inside PRIME Learn are not included/);
});

test('Study resource feature is no longer listed as an unwired Premium control', () => {
  assert.match(admin, /PREMIUM_UNWIRED_FEATURES = \['learn_ai_summaries','learn_ai_flashcards','learn_audio_learning'\]/);
  assert.doesNotMatch(admin, /PREMIUM_UNWIRED_FEATURES = \['[^']*learn_study_resources/);
});
