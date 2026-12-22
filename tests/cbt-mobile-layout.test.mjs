import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const cbt = await readFile(new URL("../cbt.html", import.meta.url), "utf8");
const setup = await readFile(new URL("../practice-setup.html", import.meta.url), "utf8");

test("mobile exam shell fills the dynamic viewport and keeps only the question pane scrollable", () => {
  assert.match(cbt, /@media\(max-width:779px\)[\s\S]*?height:100dvh/);
  assert.match(cbt, /\.app\s*\{[\s\S]*?height:100dvh/);
  assert.match(cbt, /\.content\s*\{[\s\S]*?overflow-y:auto/);
  assert.match(cbt, /padding-bottom:calc\(28px \+ env\(safe-area-inset-bottom\)\)/);
  assert.match(cbt, /\.topbar\{flex-shrink:0\}/);
  assert.match(cbt, /\.bar\{flex-shrink:0\}/);
});

test("course heading does not repeat a title that is identical to the course code", () => {
  assert.match(cbt, /title\.toLocaleLowerCase\(\) !== code\.toLocaleLowerCase\(\)/);
  assert.match(cbt, /const courseHeading = \[code, hasDistinctTitle \? title : ''\]/);
});

test("question list controls retain their click behavior and the list toggle preserves scroll position", () => {
  assert.match(cbt, /nextUnanswered\.addEventListener\('click'/);
  assert.match(cbt, /if \(!answered\(S\.qs\[target\]\)\) \{ go\(target\); return; \}/);
  assert.match(cbt, /toggle\.addEventListener\('click'/);
  assert.match(cbt, /paletteOpen = !paletteOpen;[\s\S]*?render\(false\);[\s\S]*?el\.content\.scrollTop = scrollTop/);
});

test("mock exams keep a ten-minute timer while the selected question count follows plan limits", () => {
  assert.match(setup, /const MOCK_SECS = 20/);
  assert.match(setup, /const totalMinutes = \(\) => state\.kind === 'mock' \? 10/);
  assert.match(setup, /out\.set\('count', String\(state\.count\)\); out\.set\('minutes', '10'\)/);
  assert.match(setup, /state\.kind === 'mock'\) \{ state\.count = Math\.max\(1, Math\.min\(Number\(state\.count\) \|\| 30, poolSize\(\), capQ\(\)\)\)/);
  assert.match(cbt, /const totalSecs = \(\) => minutesParam \? minutesParam \* 60 : S\.qs\.length \* secsPerQ/);
});
