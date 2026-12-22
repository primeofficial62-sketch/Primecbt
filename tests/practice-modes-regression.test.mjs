import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const setup = await readFile(new URL("../practice-setup.html", import.meta.url), "utf8");
const practice = await readFile(new URL("../practice.html", import.meta.url), "utf8");
const cbt = await readFile(new URL("../cbt.html", import.meta.url), "utf8");

test("General Practice is untimed and Timed Practice is the timed selectable mode", () => {
  assert.match(setup, /const isTimed = \(\) => state\.kind === 'mock' \|\| state\.kind === 'timed'/);
  assert.match(setup, /modeSection'\)\.hidden = !\['generic', 'timed'\]\.includes\(state\.kind\)/);
  assert.match(setup, /timeSection'\)\.hidden = !isTimed\(\) \|\| state\.kind === 'mock'/);
  assert.match(setup, /state\.kind = selected === 'timed' \? 'timed' : 'generic'; state\.mode = selected/);
  assert.doesNotMatch(setup, /state\.mode = 'timed'; \/\/ Practice Questions use the student's chosen time limit/);
});

test("timed practice launches with its selected duration and a timer", () => {
  assert.match(setup, /if \(timed\) \{[\s\S]*?out\.set\('timer', '1'\)[\s\S]*?out\.set\('minutes', String\(totalMinutes\(\)\)\)/);
  assert.match(cbt, /const mode = P\.get\('mode'\) === 'timed' \? 'timed' : 'practice'/);
  assert.match(cbt, /if \(mode !== 'timed'\) return/);
});

test("practice setup descriptions and launch parameters agree with immediate answer explanations", () => {
  assert.match(setup, /feedback: 'instant'/);
  assert.match(setup, /feedback: 'instant', \/\/ CBT provides immediate correctness and explanations/);
  assert.match(setup, /Correct answers and explanations appear immediately/);
  assert.match(cbt, /const instant = true/);
});

test("targeted question sessions never fall back to unrelated course-bank questions", () => {
  assert.match(cbt, /if \(idsParam\.length\) \{[\s\S]*?return randomize \? shuffle\(list\) : list;[\s\S]*?\/\/ Include the selected course/);
  assert.doesNotMatch(cbt, /requested question IDs returned no rows; falling back to course bank/);
});

test("Weak Topics retrieves paginated answer history and checks grouped course IDs", () => {
  assert.match(setup, /for \(let offset = 0; ; offset \+= 500\)/);
  assert.match(setup, /\.range\(offset, offset \+ 499\)/);
  assert.match(setup, /\.in\(state\.qCourseCol, courseIds\)/);
});

test("course practice dashboard exposes the six core quota-backed modes", () => {
  for (const mode of ["General Practice", "Quick Practice", "Topic Practice", "Timed Practice", "Mock Exam", "Past Questions"]) {
    if (mode === "Topic Practice") {
      assert.match(practice, /Topic Practice/);
    } else {
      assert.match(practice, new RegExp("route:'" + mode.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "'"));
    }
  }
});
