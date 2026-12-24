import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const home = await readFile(new URL('../home.html', import.meta.url), 'utf8');

test('dashboard boot watchdog overlays instead of replacing the app root', () => {
  const watchdogStart = home.indexOf('/* PRIME CBT boot watchdog:');
  const watchdogEnd = home.indexOf('</script>', watchdogStart);
  assert.ok(watchdogStart >= 0 && watchdogEnd > watchdogStart, 'boot watchdog script must exist');
  const watchdog = home.slice(watchdogStart, watchdogEnd);
  assert.match(watchdog, /id = 'primeBootRecovery'/);
  assert.match(watchdog, /document\.body\.appendChild\(overlay\)/);
  assert.doesNotMatch(watchdog, /root\.innerHTML\s*=/);
  assert.match(watchdog, /Session restoration may still\s*complete after this timeout/);
  assert.match(watchdog, /window\.setTimeout\(function \(\)[\s\S]*?\}, 15000\)/);
});

test('a late successful dashboard boot removes the watchdog overlay', () => {
  assert.match(home, /\$\('appRoot'\)\.classList\.add\('ready'\);\s*const bootRecovery = document\.getElementById\('primeBootRecovery'\);\s*if \(bootRecovery\) bootRecovery\.remove\(\);/);
});

test('auth recovery and fatal boot recovery do not leave duplicate watchdog overlays', () => {
  assert.match(home, /if \(appRoot\) appRoot\.classList\.add\('ready'\);\s*const bootRecovery = document\.getElementById\('primeBootRecovery'\);\s*if \(bootRecovery\) bootRecovery\.remove\(\);/);
  assert.match(home, /const bootRecovery = document\.getElementById\('primeBootRecovery'\);\s*if \(bootRecovery\) bootRecovery\.remove\(\);\s*const root = \$\('appRoot'\);/);
});
