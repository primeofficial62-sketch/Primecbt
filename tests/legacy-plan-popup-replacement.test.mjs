import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const home = readFileSync(new URL("../home.html", import.meta.url), "utf8");
const popup = readFileSync(new URL("../prime-pro-popup.js", import.meta.url), "utf8");

test("student Home loads the Premium UI for the daily Basic welcome popup without the legacy private popup bridge", () => {
  assert.match(home, /\/pro-ui\.js\?v=20261229-basic-daily-popup-v1/);
  assert.match(home, /PrimePro\.init\(supabaseClient\)/);
  assert.doesNotMatch(home, /\/prime-pro-popup\.js|primeGoProEntry/);
});

test("legacy home popup is replaced by the current Premium introduction and plan screen", () => {
  assert.match(popup, /window\.PrimePro\.init\(client, \{ intro: false \}\)/);
  assert.match(popup, /window\.PrimePro\.openIntro\(\)/);
  assert.match(popup, /window\.location\.assign\('\/premium\.html'\)/);
  assert.doesNotMatch(popup, /primeProPreview|pp-sheet|Choose your PRIME CBT plan/);
});

test("legacy Premium popup script is no longer included in student Home", () => {
  assert.doesNotMatch(home, /prime-pro-popup\.js/);
});

