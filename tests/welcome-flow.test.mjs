import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const page = await readFile(new URL('../index.html', import.meta.url), 'utf8');
const styles = await readFile(new URL('../assets/phase4-index-inline-2.css', import.meta.url), 'utf8');

test('welcome flow offers Get Started only after the final slide', () => {
  assert.doesNotMatch(page, /id="pcbtGetStarted"|class="pcbt-start"/);
  assert.match(page, /finalSlideVisible\s*=\s*active===slides\.length-1/);
  assert.match(page, /finalSlideVisible\?'Get Started/);
  assert.match(page, /if\(active===slides\.length-1\)\{showAccount\(\);return;\}/);
  assert.match(page, /id="pcbtNext"/);
});

test('Get Started account page has a live animated SVG and no Back to Welcome control', () => {
  assert.match(page, /class="pcbt-account-visual"/);
  assert.match(page, /aria-label="Animated graduation cap and open book"/);
  assert.doesNotMatch(page, /pcbtAccountBack|pcbt-account-back|Back to welcome/i);
  assert.match(styles, /\.pcbt-account-visual \.pcbt-orbit[^}]*animation:/);
  assert.match(styles, /\.pcbt-account-visual \.pcbt-cap[^}]*animation:/);
  assert.match(styles, /\.pcbt-account-visual \.pcbt-float[^}]*animation:/);
});
