import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const read = (name) => readFileSync(new URL("../" + name, import.meta.url), "utf8");
const authPages = ["auth.html", "login.html", "signup.html"];

test("Auth pages use one shared INITIAL_SESSION gate and avoid competing route listeners", () => {
  for (const name of authPages) {
    const source = read(name);
    assert.match(source, /PrimeAuth\.waitForInitialSession\(\)\.then/ , name);
    assert.match(source, /window\.setTimeout\(function \(\) \{ routeAfterAuth\(initial\.session\); \}, 0\)/, name);
    assert.doesNotMatch(source, /supabaseClient\.auth\.onAuthStateChange\(\(event, session\)/, name);
  }
});

test("OAuth return handling waits for the shared initial session before routing", () => {
  for (const name of authPages) {
    const source = read(name);
    assert.match(source, /isOAuthReturn/, name);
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

test("signup email verification returns through the shared auth callback page", () => {
  const signup = read("signup.html");
  const auth = read("auth.html");
  assert.match(signup, /emailRedirectTo: window\.location\.origin \+ '\/auth\.html\?mode=login'/);
  assert.match(auth, /urlParams\.has\('code'\)/);
  assert.match(auth, /routeAfterAuth\(session\)/);
});

test("Google sign-in from login always clears stale next destinations and opens the dashboard", () => {
  const login = read("login.html");
  assert.match(login, /urlParams\.get\(\x27oauth\x27\) === \x271\x27/);
  assert.match(login, /sessionStorage\.removeItem\(NEXT_KEY\)/);
  assert.match(login, /window\.location\.replace\(\x27\/home\.html\x27\)/);
});

test("Google sign-in redirects back to the page that initiated authentication", () => {
  const login = read("login.html");
  const signup = read("signup.html");
  assert.match(login, /PrimeAuth\.signInWithGoogle\('\/login\.html\?oauth=1'\)/);
  assert.match(signup, /PrimeAuth\.signInWithGoogle\('\/signup\.html\?oauth=1'\)/);
  const shared = read('prime-auth.js');
  assert.match(shared, /PRODUCTION_ORIGIN = 'https:\/\/prime-cbt\.name\.ng'/);
  assert.match(shared, /redirectTo: oauthRedirect\(path\)/);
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

test("Google OAuth click handlers surface failures and restore the button", () => {
  for (const name of ["login.html", "signup.html", "auth.html"]) {
    const source = read(name);
    assert.match(source, /typeof window\.PrimeAuth\.signInWithGoogle !== 'function'/, name);
    assert.match(source, /catch \(error\) \{[\s\S]*?Google sign-in failed:/, name);
    assert.match(source, /btn\.disabled = false/, name);
    assert.match(source, /Google sign-in did not start/, name);
  }
});


test("email sign-in waits for initial Supabase session restoration and routes without an arbitrary delay", () => {
  const login = read("login.html");
  const auth = read("auth.html");
  for (const source of [login, auth]) {
    assert.match(source, /await window\.PrimeAuth\.waitForInitialSession\(\);/);
    assert.match(source, /routeAfterAuth\(data\.session\)/);
    assert.doesNotMatch(source, /setTimeout\(\(\) => routeAfterAuth\(data\.session\), 700\)/);
  }
});

test("OAuth callback pages hide the sign-in UI until callback routing completes", () => {
  for (const name of ["login.html", "auth.html"]) {
    const source = read(name);
    assert.match(source, /document\.documentElement\.style\.visibility = 'hidden'/);
    assert.match(source, /document\.documentElement\.style\.visibility = ''/);
  }
});


test("legacy existing users are provisioned with the entered password and must verify email", () => {
  const login = read("login.html");
  assert.match(login, /Existing students are being onboarded to the fresh Auth project/);
  assert.match(login, /supabaseClient\.auth\.signUp\(\{/);
  assert.match(login, /options: \{ emailRedirectTo: window\.location\.origin \+ '\/auth\.html\?mode=login' \}/);
  assert.match(login, /We created your new PRIME CBT login/);
  assert.match(login, /verifyOtp\(\{[\s\S]*?type: 'signup'/);
});

test("an existing Auth identity is never mistaken for a newly provisioned legacy account", () => {
  const login = read("login.html");
  assert.match(login, /data\.user && Array\.isArray\(data\.user\.identities\) && data\.user\.identities\.length === 0/);
  assert.match(login, /resetPasswordForEmail\(email\)/);
  assert.match(login, /type: 'recovery'/);
});

test("new email registrations require OTP verification before entering the app", () => {
  const signup = read("signup.html");
  assert.match(signup, /auth\.signUp\(\{/);
  assert.match(signup, /data\.session[\s\S]*?Email confirmation is required/);
  assert.match(signup, /verifyOtp\(\{[\s\S]*?type: 'signup'/);
});

test("email verification routes immediately after Supabase returns a verified session", () => {
  for (const name of ["login.html", "signup.html"]) {
    const source = read(name);
    assert.match(source, /verifyOtp\(\{[\s\S]*?type: 'signup'/);
    assert.doesNotMatch(source, /setTimeout\(\(\) => routeAfterAuth\(verifiedData\.session\), 700\)/);
  }
});

test("unconfirmed sign-in never auto-resends and invalidates the code already in the inbox", () => {
  for (const name of authPages) {
    const source = read(name);
    const start = source.indexOf("if (/not confirmed/i.test(error.message))");
    assert.ok(start >= 0, name + " must handle unconfirmed sign-in");
    const end = source.indexOf("\n      }", start);
    const branch = source.slice(start, end);
    assert.doesNotMatch(branch, /auth\.resend\(/, name + " must not auto-resend");
    assert.match(branch, /pendingVerifyEmail = email/, name);
    assert.match(branch, /stopCooldown\(/, name);
    assert.match(branch, /Requesting another code invalidates earlier codes/, name);
  }
});

test("manual OTP resend tells students to use only the newest code", () => {
  for (const name of authPages) {
    const source = read(name);
    assert.match(source, /Use only the newest email; earlier codes are no longer valid\./, name);
    assert.match(source, /runCooldown\(resendCodeLink, 60, 'Resend code'\)/, name);
  }
});

test("all email verification pages route immediately and explain superseded OTP codes", () => {
  for (const name of authPages) {
    const source = read(name);
    assert.match(source, /verifyOtp\(\{[\s\S]*?type: 'signup'/);
    assert.doesNotMatch(source, /setTimeout\(\(\) => routeAfterAuth\(verifiedData\.session\), 700\)/);
    assert.match(source, /This code has expired or was replaced by a newer code/);
    assert.match(source, /Tap Resend code once, then use only the newest email/);
  }
});
