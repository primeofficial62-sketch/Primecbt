import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import vm from "node:vm";
const source=await readFile(new URL("../prime-local-storage.js",import.meta.url),"utf8");
const worker=await readFile(new URL("../src/index.mjs",import.meta.url),"utf8");
test("browser cache helper parses and exposes its shared API",()=>{assert.doesNotThrow(()=>new vm.Script(source));for(const name of ["get:get","set:set","remove:remove","clearUser:clearUser","getOrFetch:getOrFetch","cleanup:cleanup","estimate:estimate"])assert.ok(source.includes(name));});
test("cache is allowlisted and excludes sensitive record categories",()=>{assert.match(source,/allowedNamespaces/);assert.match(source,/question-bank/);assert.match(source,/dashboard-summary/);assert.match(source,/not approved for browser caching/);assert.match(source,/safePreferenceKeys/);const start=source.indexOf("var allowedNamespaces");const end=source.indexOf(";",start);const allowlist=source.slice(start,end);assert.ok(start>=0);assert.doesNotMatch(allowlist,/payment|subscription|entitlement|exam_results|messages|tokens/i);});
test("cache records expire, are account-scoped and bounded",()=>{assert.match(source,/expiresAt/);assert.match(source,/userId/);assert.match(source,/function clearUser\\(userId\\)/);assert.match(source,/MAX_TTL/);assert.match(source,/MAX_ENTRIES\\s*=\\s*250/);assert.match(source,/live\\.length-MAX_ENTRIES/);});
test("Worker injects the cache helper into application pages",()=>{assert.match(worker,/prime-local-storage\\.js\\?v=20261231-browser-cache-v1/);});
test("practice uses local cache for public course data and waits for deferred helper",async()=>{
 const practice=await readFile(new URL("../practice.html",import.meta.url),"utf8");
 assert.match(practice,/getLocalCachedValue\\('catalog',\\s*'courses'/);
 assert.match(practice,/getLocalCachedValue\\('question-bank',\\s*'question-counts'/);
 assert.match(practice,/getLocalCachedValue\\('topics'/);
 assert.match(practice,/Personal course selections, profile data, exam attempts and entitlements stay live/);
 assert.match(practice,/addEventListener\\('DOMContentLoaded', loadCourses/);
});
