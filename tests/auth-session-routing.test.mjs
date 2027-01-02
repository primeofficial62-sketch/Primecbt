import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const read = (name) => readFileSync(new URL("../" + name, import.meta.url), "utf8");
const authPages = ["auth.html", "login.html", "signup.html"];

test("OAuth auth-state callbacks defer routing until outside Supabase's internal lock", () => {
  for (const name of authPages) {
    const source = read(name);
    assert.match(source, /onAuthStateChange\(\(event, session\) => \{[\s\S]*?window\.setTimeout\(function \(\) \{ routeAfterAuth\(session\); \}, 0\);/, name);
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

test("new University accounts receive permanent university pathway metadata", () => {
  const source = read("signup.html");
  assert.match(source, /pathway: 'institutional_learning'/);
  assert.match(source, /prime_experience: 'university_learning'/);
  assert.match(source, /requested_account_role: requestedRole/);
  assert.match(source, /auth\.signUp\(/);
});

test("email/password signup requires no verification and returns the user to login", () => {
  const signup = read("signup.html");
  assert.match(signup, /supabaseClient\.auth\.signUp/);
  assert.match(signup, /options: \{ data: meta \}/);
  assert.match(signup, /signOut\(\{ scope: 'local' \}\)/);
  assert.match(signup, /window\.location\.replace\('\/login\.html\?mode=login&registered=1'\)/);
  assert.doesNotMatch(signup, /emailRedirectTo/);
  assert.doesNotMatch(signup, /type: ['"]signup['"]/);
});

test("legacy users without a new Auth identity are provisioned only after invalid password login", () => {
  for (const name of ["login.html", "signup.html"]) {
    const source = read(name);
    assert.match(source, /signInWithPassword/);
    assert.match(source, /invalid login credentials/);
    assert.match(source, /account_recovered_from_legacy: true/);
    assert.match(source, /created && created\.session/);
    assert.doesNotMatch(source, /auth\.resend\(\s*\{\s*type: ['"]signup['"]/);
  }
});

test("password recovery is the only email-code verification flow", () => {
  for (const name of ["login.html", "signup.html"]) {
    const source = read(name);
    assert.match(source, /resetPasswordForEmail/);
    assert.match(source, /type: ['"]recovery['"]/);
    assert.doesNotMatch(source, /type: ['"]signup['"]/);
    assert.doesNotMatch(source, /auth\.resend\(/);
    assert.doesNotMatch(source, /panel-verify|pendingVerifyEmail|verifyEmail/);
  }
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
    assert.match(source, /\.html/);
    assert.match(source, /v\.indexOf\('\/\/'\) >= 0/);
    assert.ok(source.includes(".test(v)"), name + " must validate the next-path pattern");
  }
});

test("Google profile setup remains limited to newly created Google accounts", () => {
  const gate = read("profile-gate.js");
  assert.match(gate, /user\.app_metadata\?\.provider !== 'google'/);
  assert.match(gate, /createdMs < PROFILE_SETUP_CUTOFF_MS/);
  assert.match(gate, /user_metadata\?\.profile_completed !== true/);
});

test("public entry and authentication pages expose only PRIME CBT University", () => {
  const landing = read("index.html");
  assert.ok(landing.includes('href="/signup.html"'));
  assert.ok(landing.includes("finalSlideVisible?'Get Started"));
  assert.ok(!landing.includes('id="pcbtGetStarted"'));
  assert.ok(landing.includes('href="/signup.html" class="pcbt-account-signup"'));
  assert.ok(landing.includes('href="/login.html?mode=login" class="pcbt-account-signin"'));
  assert.ok(landing.includes("university learning, course-based practice and academic resources"));
  for (const name of ["index.html", "login.html", "signup.html", "auth.html"]) {
    const source = read(name).toLowerCase();
    for (const term of ["prime exams", "external exams", "external_exams", "exam_preparation", "exam-signup.html", "exam-login.html", "exam-dashboard.html"]) {
      assert.ok(!source.includes(term), name + " still contains retired product reference: " + term);
    }
  }
});
