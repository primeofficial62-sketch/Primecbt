import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";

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










test("email/password signup has no verification step and returns users to login", () => {
  for (const name of ["login.html", "signup.html", "auth.html"]) {
    const source = read(name);
    assert.ok(source.includes("supabaseClient.auth.signUp({"), name);
    assert.ok(source.includes("signOut({ scope: 'local' })"), name);
    assert.ok(source.includes("/login.html?mode=login&registered=1"), name);
    for (const term of ["panel-verify", "pendingVerifyEmail", "verifyEmail", "type: 'signup'", "auth.resend(", "emailRedirectTo"]) {
      assert.ok(!source.includes(term), name + " contains removed signup verification: " + term);
    }
  }
});

test("legacy email/password login provisions a missing Auth identity without verification", () => {
  for (const name of ["login.html", "signup.html", "auth.html"]) {
    const source = read(name);
    assert.ok(source.includes("signInWithPassword"), name);
    assert.ok(source.includes("account_recovered_from_legacy: true"), name);
    assert.ok(source.includes("created && created.session"), name);
    assert.ok(!source.includes("type: 'signup'"), name);
    assert.ok(!source.includes("auth.resend("), name);
  }
});

test("password recovery is the only email-code flow and Google OAuth remains present", () => {
  for (const name of ["login.html", "signup.html", "auth.html"]) {
    const source = read(name);
    assert.ok(source.includes("resetPasswordForEmail"), name);
    assert.ok(source.includes("type: 'recovery'"), name);
    assert.ok(source.includes("PrimeAuth.signInWithGoogle"), name);
    assert.ok(!source.includes("type: 'signup'"), name);
    assert.ok(!source.includes("auth.resend("), name);
    assert.ok(!source.includes("emailRedirectTo"), name);
  }
});


test("all inline JavaScript on authentication pages parses without syntax errors", () => {
  for (const name of ["login.html", "signup.html", "auth.html", "settings.html"]) {
    const source = read(name);
    const scriptChunks = source.split("<script").slice(1);
    let parsed = 0;
    for (const chunk of scriptChunks) {
      const open = chunk.indexOf(">");
      const close = chunk.indexOf("</script>");
      if (open < 0 || close < 0) continue;
      const attrs = chunk.slice(0, open);
      const body = chunk.slice(open + 1, close);
      if (!body.trim() || attrs.includes("application/json") || attrs.includes("importmap")) continue;
      new vm.Script(body, { filename: name });
      parsed++;
    }
    assert.ok(parsed > 0, name + " must contain inline JavaScript");
  }
});


test("account settings cannot trigger a non-recovery email confirmation", () => {
  const settings = read("settings.html");
  assert.ok(settings.includes('id="ecEmail"'));
  assert.ok(settings.includes("readonly aria-readonly="));
  assert.ok(!settings.includes("auth.updateUser({ email })"));
  assert.ok(settings.includes("Password recovery is the only email-code flow."));
});
