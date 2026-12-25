import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const learn = await readFile(new URL('../learn.js', import.meta.url), 'utf8');
const materials = await readFile(new URL('../materials.html', import.meta.url), 'utf8');
const admin = await readFile(new URL('../admin/admin.html', import.meta.url), 'utf8');

test('PRIME Learn audio controls remain hidden until the audio entitlement is confirmed', () => {
  for (const id of ['learnListen','learnPause','learnStop','learnSpeakAnswer']) {
    assert.match(materials, new RegExp('id="' + id + '" hidden'));
  }
  assert.match(learn, /p_feature_key:'learn_audio_learning'/);
  assert.match(learn, /if\(learnAudioAllowed\)\['learnListen','learnPause','learnStop','learnSpeakAnswer'\]/);
});

test('Starting lesson or answer audio rechecks the current Premium entitlement and fails closed', () => {
  assert.match(learn, /async function speak\(t\)/);
  assert.match(learn, /const access=await db\.rpc\('prime_consume_premium_activity'/);
  assert.match(learn, /if\(access\.error\|\|!access\.data\|\|access\.data\.allowed!==true\)/);
  assert.match(learn, /speechSynthesis/);
});

test('PRIME Learn audio is no longer marked as an unwired Premium feature', () => {
  assert.match(admin, /PREMIUM_UNWIRED_FEATURES = \[\]/);
});
