import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import vm from "node:vm";

const sw = await readFile(new URL("../sw.js", import.meta.url), "utf8");
const manifest = JSON.parse(await readFile(new URL("../manifest.webmanifest", import.meta.url), "utf8"));
const offline = await readFile(new URL("../offline.html", import.meta.url), "utf8");

test("service worker source is valid JavaScript", () => {
  assert.doesNotThrow(() => new vm.Script(sw));
});

test("all page navigations use network-first and are not read from a page cache", () => {
  assert.match(sw, /if\s*\(request\.mode === "navigate"\)\s*\{\s*event\.respondWith\(networkFirstNavigation\(request\)\)/);
  assert.match(sw, /async function networkFirstNavigation\(request\)/);
  const navigation = sw.slice(sw.indexOf("async function networkFirstNavigation"), sw.indexOf("function safeNotificationUrl"));
  assert.doesNotMatch(navigation, /cache\.match|cache\.put/);
});

test("redirected navigations are surfaced as browser redirects and never cached", () => {
  assert.match(sw, /if \(response && response\.redirected\) return Response\.redirect\(response\.url\)/);
  assert.match(sw, /response\.type !== "opaqueredirect"/);
  assert.match(sw, /redirect: "follow"/);
});

test("offline page is fetched using its final clean URL and install failures are non-fatal", () => {
  assert.match(sw, /const OFFLINE_URL = "\/offline"/);
  assert.match(sw, /fetch\(url\.href, \{ cache: "no-store", redirect: "follow" \}\)/);
  assert.match(sw, /!response\.redirected/);
  assert.match(sw, /await self\.skipWaiting\(\)/);
  assert.match(offline, /Connection interrupted/);
});

test("new worker removes old navigation/page caches and takes control", () => {
  assert.match(sw, /static-|pages-|images-|prime-static-|prime-images-|prime-offline-/);
  assert.match(sw, /await self\.clients\.claim\(\)/);
});

test("installed app starts on the clean home route", () => {
  assert.equal(manifest.start_url, "/home");
  assert.equal(manifest.scope, "/");
});

test("notification destinations are same-origin, clean, and retain query and hash", () => {
  assert.match(sw, /if \(url\.origin !== self\.location\.origin\) return "\/"/);
  assert.match(sw, /url\.pathname \+ url\.search \+ url\.hash/);
  assert.match(sw, /url\.pathname === "\/index\.html"\) url\.pathname = "\/"/);
});

test("Cloudflare HTML rewriting cleans same-origin links but preserves query and fragment", async () => {
  const worker = await readFile(new URL("../src/index.mjs", import.meta.url), "utf8");
  assert.match(worker, /function cleanInternalHtmlHref/);
  assert.match(worker, /target\.pathname === "\/index\.html"[\s\S]*?target\.pathname\.replace\(\/\\\.html\$\/i, ""\)/);
  assert.match(worker, /return target\.pathname \+ target\.search \+ target\.hash/);
  assert.match(worker, /target\.origin !== baseUrl\.origin/);
  assert.match(worker, /rewriteInternalHtmlLinks\(new HTMLRewriter\(\), incomingUrl\)/);
});

test("slow navigations receive a 60-second timeout and one network retry before offline fallback", () => {
  assert.match(sw, /const NAV_TIMEOUT_MS = 60000/);
  const navigation = sw.slice(sw.indexOf("async function networkFirstNavigation"), sw.indexOf("function safeNotificationUrl"));
  assert.match(navigation, /attempt < 2/);
  assert.match(navigation, /\[502, 503, 504\]/);
  assert.match(navigation, /navigator\.onLine === false/);
  assert.match(navigation, /setTimeout\(resolve, 700\)/);
  assert.match(offline, /temporary network delay/);
});

test("service worker script delivery bypasses stale caches and registration uses the current versioned URL", async () => {
  const worker = await readFile(new URL('../src/index.mjs', import.meta.url), 'utf8');
  const landing = await readFile(new URL('../index.html', import.meta.url), 'utf8');
  const push = await readFile(new URL('../push.js', import.meta.url), 'utf8');
  assert.match(worker, /incomingUrl\.pathname === "\/sw\.js"/);
  assert.match(worker, /no-store, no-cache, must-revalidate, max-age=0/);
  assert.match(landing, /serviceWorker\.register\("\/sw\.js\?v=v132-cbt-navigation-resilience-20261228"/);
  assert.match(push, /serviceWorker\.register\('\/sw\.js\?v=v132-cbt-navigation-resilience-20261228'/);
});
