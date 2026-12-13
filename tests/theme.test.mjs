import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const [themeCss, themeJs, rolloutJs, worker, serviceWorker] = await Promise.all([
  readFile(new URL('../prime-theme.css', import.meta.url), 'utf8'),
  readFile(new URL('../prime-theme.js', import.meta.url), 'utf8'),
  readFile(new URL('../theme-rollout.js', import.meta.url), 'utf8'),
  readFile(new URL('../src/index.mjs', import.meta.url), 'utf8'),
  readFile(new URL('../sw.js', import.meta.url), 'utf8')
]);

test('light mode uses a white canvas, black text and burnt-orange accents', () => {
  assert.match(themeCss, /html\[data-prime-theme="light"\][\s\S]*?--bg:#FFFFFF!important/);
  assert.match(themeCss, /--tx:#171717!important/);
  assert.match(themeCss, /--em:#C65D1E!important/);
});

test('light mode keeps frosted glass surfaces and blur', () => {
  assert.match(themeCss, /rgba\(255,255,255,\.78\)/);
  assert.match(themeCss, /backdrop-filter:blur\(18px\)/);
  assert.match(themeCss, /inset 0 1px 0 rgba\(255,255,255,\.92\)/);
});

test('dark palette remains black with white text and orange accents', () => {
  assert.match(themeCss, /html\[data-prime-theme="dark"\][\s\S]*?--bg:#000000!important/);
  assert.match(themeCss, /--tx:#FFFFFF!important/);
  assert.match(themeCss, /--em:#C65D1E!important/);
});

test('WhatsApp support retains its official green in both themes', () => {
  assert.match(themeCss, /\.wa-fab[^\n]*#25D366/);
});

test('theme changes update the staged palette without changing its account gate', () => {
  assert.match(themeJs, /prime:theme-change/);
  assert.match(rolloutJs, /rolloutEnabled && !lightMode/);
  assert.match(rolloutJs, /prime:theme-change/);
  assert.match(worker, /imodumicheal519@gmail\.com/);
  assert.match(worker, /localStorage\.getItem\("prime-cbt-theme"\)!=="light"/);
});

test('Worker serves the refreshed persistent theme assets', () => {
  assert.match(worker, /prime-theme\.css\?v=2/);
  assert.match(worker, /prime-theme\.js\?v=2/);
});
