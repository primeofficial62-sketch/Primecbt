import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import vm from "node:vm";
const source=await readFile(new URL("../prime-local-storage.js",import.meta.url),"utf8");
const worker=await readFile(new URL("../src/index.mjs",import.meta.url),"utf8");
test("browser cache helper parses and exposes its shared API",()=>{assert.doesNotThrow(()=>new vm.Script(source));for(const name of ["get:get","set:set","remove:remove","clearUser:clearUser","getOrFetch:getOrFetch","cleanup:cleanup","estimate:estimate"])assert.ok(source.includes(name));});
test("cache is allowlisted and excludes sensitive record categories",()=>{assert.match(source,/allowedNamespaces/);assert.match(source,/question-bank/);assert.match(source,/dashboard-summary/);assert.match(source,/not approved for browser caching/);assert.match(source,/safePreferenceKeys/);const start=source.indexOf("var allowedNamespaces");const end=source.indexOf(";",start);const allowlist=source.slice(start,end);assert.ok(start>=0);assert.doesNotMatch(allowlist,/payment|subscription|entitlement|exam_results|messages|tokens/i);});
test("cache records expire, are account-scoped and bounded",()=>{assert.ok(source.includes("expiresAt"));assert.ok(source.includes("function clearUser(userId)"));assert.ok(source.includes("MAX_TTL"));assert.ok(source.includes("MAX_ENTRIES = 250"));assert.ok(source.includes("live.length-MAX_ENTRIES"));});
test("Worker injects the cache helper into application pages",()=>{assert.ok(worker.includes("prime-local-storage.js?v=20261231-browser-cache-v1"));});
test("practice uses local cache for public course data and waits for deferred helper",async()=>{
 const practice=await readFile(new URL("../practice.html",import.meta.url),"utf8");
 assert.ok(practice.includes("getLocalCachedValue('catalog', 'courses'"));
 assert.ok(practice.includes("getLocalCachedValue('question-bank', 'question-counts'"));
 assert.ok(practice.includes("getLocalCachedValue('topics'"));
 assert.ok(practice.includes("Personal course selections, profile data, exam attempts and entitlements stay live"));
 assert.ok(practice.includes("addEventListener('DOMContentLoaded', loadCourses"));
});
