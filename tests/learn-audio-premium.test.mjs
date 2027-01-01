import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const learn = await readFile(new URL('../learn.js', import.meta.url), 'utf8');
const materials = await readFile(new URL('../materials.html', import.meta.url), 'utf8');

test('PRIME Learn audio controls remain hidden until entitlement checks are migrated to D1', () => {
  for (const id of ['learnListen','learnPause','learnStop']) assert.match(materials, new RegExp('id="' + id + '" hidden'));
  assert.match(learn, /\['learnListen','learnPause','learnStop'\]\.forEach\(id=>\$\(id\)\.hidden=true\)/);
  assert.doesNotMatch(learn, /db\.rpc\(/);
});

test('Lesson audio fails closed rather than querying the retired database', () => {
  assert.match(learn, /async function speak\(t\)/);
  assert.match(learn, /Lesson audio is temporarily unavailable while account entitlements are being connected to D1/);
  assert.doesNotMatch(learn, /prime_premium_feature_allowed/);
});
