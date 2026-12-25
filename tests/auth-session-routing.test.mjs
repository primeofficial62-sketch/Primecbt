import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const read = (name) => readFileSync(new URL("../" + name, import.meta.url), "utf8");
const authPages = ["auth.html", "login.html", "signup.html"];

test("OAuth auth-state callbacks defer routing until outside Supabase's internal lock", () => {
  for (const name of authPages) {
    const source = read(name);
    assert.match(
      source,
      /onAuthStateChange\(\(event, session\) => \{[\s\S]*?window\.setTimeout\(function \(\) \{ routeAfterAuth\(session\); \}, 0\);/
    , name + " must defer post-auth routing");
    const callback = source.match(/onAuthStateChange\(\(event, session\) => \{([\s\S]*?)\n\s*\}\);/);
    assert.ok(callback, name + " must have a bounded auth-state callback");
    assert.doesNotMatch(callback[1].replace(/window\.setTimeout\(function \(\) \{ routeAfterAuth\(session\); \}, 0\);/, ""), /routeAfterAuth\(session\)/);
  }
});

test("OAuth return handling routes both INITIAL_SESSION and SIGNED_IN events", () => {
  for (const name of authPages) {
    const source = read(name);
    assert.match(source, /event === 'SIGNED_IN' \|\| event === 'INITIAL_SESSION'/, name);
    assert.match(source, /urlParams\.has\('code'\)/, name);
    assert.match(source, /returnParams\.has\('access_token'\)/, name);
  }
});

test("legacy External Examinations accounts are never silently routed into University Learning", () => {
  for (const name of authPages) {
    const source = read(name);
    const start = source.indexOf("if (legacyMeta.prime_experience === 'external_exams'");
    const end = source.indexOf("\n    if (requestedStaffRole)", start);
    assert.ok(start >= 0 && end > start, name + " must keep the pathway guard before campus role routing");
    const guard = source.slice(start, end);
    assert.match(guard, /legacyMeta\.pathway === 'exam_preparation'/);
    assert.match(guard, /showToast\(/);
    assert.doesNotMatch(guard, /auth\.signOut/);
    assert.doesNotMatch(guard, /goNext\(/);
  }
});

test("new University Learning accounts receive permanent university pathway metadata", () => {
  const source = read("signup.html");
  assert.match(source, /pathway: 'institutional_learning'/);
  assert.match(source, /prime_experience: 'university_learning'/);
  assert.match(source, /let pathway = 'inst'/);
  assert.match(source, /const selected = button\.dataset\.path === 'inst'/);
  assert.doesNotMatch(source, /pathway:\s*userSelectedPathway/);
});

test("signup email verification returns through the shared auth callback page", () => {
  const signup = read("signup.html");
  const auth = read("auth.html");
  assert.match(signup, /emailRedirectTo: window\.location\.origin \+ '\/auth\.html\?mode=login'/);
  assert.match(auth, /urlParams\.has\('code'\)/);
  assert.match(auth, /routeAfterAuth\(session\)/);
});

test("Google sign-in redirects back to the page that initiated authentication", () => {
  const login = read("login.html");
  const signup = read("signup.html");
  assert.match(login, /redirectTo: 'https:\/\/prime-cbt\.name\.ng\/login\.html\?oauth=1'/);
  assert.match(signup, /redirectTo: 'https:\/\/prime-cbt\.name\.ng\/signup\.html\?oauth=1'/);
});

test("authentication next destinations reject external origins and executable URLs", () => {
  for (const name of authPages) {
    const source = read(name);
    assert.match(source, /function safeNext\(v\)/);
    assert.match(source, /A-Za-z0-9_/);
    assert.match(source, /\\.html/);
    assert.match(source, /v\.indexOf\('\/\/'\) >= 0/);
    assert.match(source, /external/);
    assert.match(source, /test\(dest\)/);
    assert.match(source, /dest = 'home\.html'/);
  }
});

test("Google profile setup remains limited to newly created Google accounts", () => {
  const gate = read("profile-gate.js");
  assert.match(gate, /user\.app_metadata\?\.provider !== 'google'/);
  assert.match(gate, /createdMs < PROFILE_SETUP_CUTOFF_MS/);
  assert.match(gate, /user_metadata\?\.profile_completed !== true/);
});

test("welcome journey routes users through the division chooser before authentication", () => {
  const landing = read("index.html");
  const started = read("get-started.html");
  assert.ok(landing.includes('href="/get-started.html"'));
  assert.ok(landing.includes("location.assign('/get-started.html')"));
  assert.ok(started.includes('href="/signup.html"'));
  assert.ok(started.includes('href="/login.html"'));
  assert.match(started, /PRIME CAMPUS/);
  assert.match(started, /PRIME EXAMS/);
  assert.match(started, /JAMB \/ UTME/);
  assert.match(started, /WAEC, NECO and GCE/);
  assert.match(started, /href="\/exam-signup\.html"/);
  const examsCard = started.slice(started.indexOf('<article class="choice exams">'));
  assert.match(examsCard, /href="\/exam-signup\.html"/);
  assert.doesNotMatch(examsCard, /href="\/login\.html"/);
});
