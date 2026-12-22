import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const home = readFileSync(new URL('../home.html', import.meta.url), 'utf8');

test('dashboard uses the shared persistent Supabase client and waits for INITIAL_SESSION', () => {
  const auth = readFileSync(new URL('../prime-auth.js', import.meta.url), 'utf8');
  assert.match(home, /src="\/prime-auth\.js\?v=20261221-shared-auth"/);
  assert.match(home, /const supabaseClient = window\.PrimeAuth\.client/);
  assert.match(auth, /persistSession: true/);
  assert.match(auth, /autoRefreshToken: true/);
  assert.match(auth, /storage: w\.localStorage/);
  assert.match(auth, /event !== 'INITIAL_SESSION'/);
  assert.match(home, /await window\.PrimeAuth\.waitForInitialSession\(\)/);
  assert.doesNotMatch(home, /Promise\.race\(\[\s*supabaseClient\.auth\.getSession/);
});

test('dashboard never treats profile or data-loading errors as an authentication failure', () => {
  const guard = home.slice(home.indexOf('async function loadUser()'), home.indexOf('const user = session.user;'));
  assert.match(guard, /catch \(error\)[\s\S]*?showSessionRecovery\(\)/);
  assert.match(guard, /if \(!session\)[\s\S]*?location\.replace\('\/login\.html/);
  assert.doesNotMatch(guard, /signOut\s*\(/);
});

test('dashboard hero carousel starts on page load, rotates reliably, and pauses only while hidden', () => {
  assert.match(home, /function stopHeroCarousel\(\)/);
  assert.match(home, /function startHeroCarousel\(\)/);
  assert.match(home, /heroSlideTimer=window\.setInterval\([\s\S]*?\},5500\)/);
  assert.match(home, /document\.addEventListener\('DOMContentLoaded',startHeroCarousel/);
  assert.match(home, /window\.addEventListener\('pageshow',startHeroCarousel/);
  assert.match(home, /if\(document\.hidden\)stopHeroCarousel\(\)/);
  assert.match(home, /document\.addEventListener\('visibilitychange'/);
  assert.doesNotMatch(home.slice(home.indexOf('function startHeroCarousel'), home.indexOf('async function refreshPremiumHero')), /heroMotionPreference\.matches/);
  assert.match(home, /@media\(prefers-reduced-motion:reduce\)\{\.hero-slide\{transition:none!important\}\}/);
});

test('dashboard hero images load only when their slide becomes active', () => {
  assert.match(home, /image\.dataset\.src=imageUrl/);
  assert.match(home, /const image=el\.querySelector\('img\[data-src\]'\)/);
  assert.match(home, /image\.src=image\.dataset\.src;delete image\.dataset\.src/);
  assert.match(home, /w=1000&q=72/);
  assert.doesNotMatch(home, /w=1600&q=85/);
});

test('dashboard inline JavaScript parses without syntax errors', async () => {
  const vm = await import('node:vm');
  const openTags = [...home.matchAll(/<script\b[^>]*>/gi)];
  assert.ok(openTags.length >= 10, 'expected the dashboard inline scripts to be present');
  openTags.forEach((match, index) => {
    if (/\bsrc=/i.test(match[0])) return;
    const start = match.index + match[0].length;
    const end = home.indexOf('</script>', start);
    if (end < 0) return;
    const source = home.slice(start, end);
    if (!source.trim()) return;
    assert.doesNotThrow(() => new vm.Script(source, { filename: 'home.html:inline-script-' + index }), 'inline script ' + index);
  });
});

test('dashboard document has no duplicate element IDs', () => {
  const ids = [...home.matchAll(/\bid=["']([^"']+)["']/g)].map(match => match[1]);
  const duplicates = ids.filter((id, index) => ids.indexOf(id) !== index);
  assert.deepEqual([...new Set(duplicates)], []);
});

test('exam date save always re-enables the control after Supabase errors', () => {
  assert.match(home, /try\s*\{\s*const \{ error \} = await supabaseClient\.auth\.updateUser\(\{ data: \{ exam_date: val \} \}\)/);
  assert.match(home, /finally\s*\{\s*btn\.disabled = false;\s*\}/);
  assert.match(home, /Could not save your exam date\. Check your connection and try again\./);
});


test('dashboard logout is local, single-shot, and protected from stale-session auto-routing', () => {
  assert.match(home, /EXPLICIT_LOGOUT_KEY = 'prime_explicit_logout_v1'/);
  assert.match(home, /signOut\(\{ scope: 'local' \}\)/);
  assert.match(home, /logoutButton\.dataset\.loggingOut === '1'/);
  assert.match(home, /sessionStorage\.setItem\(EXPLICIT_LOGOUT_KEY, '1'\)/);
  const login = readFileSync(new URL('../login.html', import.meta.url), 'utf8');
  assert.match(login, /explicitLogoutPending/);
  assert.match(login, /if \(explicitLogoutPending\)[\s\S]*?signOut\(\{ scope: 'local' \}\)[\s\S]*?window\.PrimeAuth\.clearLegacySession\(\)[\s\S]*?showPage\(\)/);
});

test('pending staff status never revokes an authenticated user session', () => {
  const authPages = ['home.html', 'login.html', 'signup.html'].map(
    (name) => readFileSync(new URL('../' + name, import.meta.url), 'utf8')
  );
  for (const page of authPages) {
    const pendingBranches = [...page.matchAll(/(?:application_status|application\.data\?\.status) === 'pending'[\s\S]{0,450}/g)];
    assert.ok(pendingBranches.length > 0, 'expected pending application handling');
    for (const branch of pendingBranches) {
      assert.match(branch[0], /staff-pending\.html/);
      assert.doesNotMatch(branch[0], /signOut\s*\(/, 'pending status must not sign the user out');
    }
  }
  const home = authPages[0];
  const login = authPages[1];
  assert.equal([...home.matchAll(/\.auth\.signOut\s*\(/g)].length, 1, 'Home may sign out only on explicit user logout');
  assert.equal([...login.matchAll(/\.auth\.signOut\s*\(/g)].length, 1, 'Login may sign out only on explicit logout landing');
});

test('dashboard redirects only after a confirmed empty initial session', () => {
  const guard = home.slice(home.indexOf('async function loadUser()'), home.indexOf('const user = session.user;'));
  assert.match(guard, /await window\.PrimeAuth\.waitForInitialSession\(\)/);
  assert.match(guard, /if \(!session\)[\s\S]*?location\.replace\('\/login\.html/);
  assert.doesNotMatch(guard, /auth\.signOut\s*\(/);
});

test('maintenance gate recognises sessions saved by Remember me off', () => {
  const gate = readFileSync(new URL('../maintenance-gate.js', import.meta.url), 'utf8');
  assert.match(gate, /localStorage\.getItem\(key\) \|\| sessionStorage\.getItem\(key\)/);
});

test('Home weak topics use persisted Supabase practice results, not the retired local-only score key', () => {
  const weak = home.slice(home.indexOf('async function initWeak(user)'), home.indexOf('// ----- Latest announcement banner'));
  assert.match(weak, /from\('test_results'\)/);
  assert.match(weak, /select\('topic,course_code,course_title,score,total_questions,created_at'\)/);
  assert.match(weak, /\.eq\('user_id', user\.id\)/);
  assert.match(weak, /\.limit\(500\)/);
  assert.match(weak, /group\.correct \+= Number\(row\.score\)/);
  assert.match(weak, /group\.total \+= Number\(row\.total_questions\)/);
  assert.doesNotMatch(weak, /pcbt_scores_/);
  const startup = home.slice(home.indexOf('const backgroundTasks = ['), home.indexOf('// Reveal only after'));
  assert.match(startup, /startNotifications\(user\)/);
  assert.doesNotMatch(startup, /initWeak\(user\)/);
  assert.match(home, /requestIdleCallback\(loadWeakTopics, \{ timeout: 2500 \}\)/);
  assert.match(home, /window\.setTimeout\(loadWeakTopics, 1200\)/);
});

test('Home weak-topic practice links open the matching course when its code is available', () => {
  const weak = home.slice(home.indexOf('async function initWeak(user)'), home.indexOf('// ----- Latest announcement banner'));
  assert.match(weak, /practice-setup\.html\?course=/);
  assert.match(weak, /encodeURIComponent\(row\.courseCode\)/);
  assert.match(weak, /Open practice for course /);
});

test('sign-in and sign-up stay on separate branded pages with no visible mode switcher', () => {
  const login = readFileSync(new URL('../login.html', import.meta.url), 'utf8');
  const signup = readFileSync(new URL('../signup.html', import.meta.url), 'utf8');
  for (const page of [login, signup]) {
    assert.match(page, /src="\/auth-prime-cbt-logo\.svg\?v=20261221-auth"/);
    assert.match(page, /alt="PRIME CBT"/);
    assert.match(page, /class="auth-card-brand"/);
    assert.doesNotMatch(page, /class="switcher"[^>]*role="tablist"/);
    assert.doesNotMatch(page, />Sign Up<\/button>[\s\S]*?>Sign In<\/button>/);
  }
  assert.match(login, /<div class="panel active" id="panel-login">/);
  assert.match(signup, /<body data-auth-mode="register">/);
  assert.match(signup, /<div class="panel active" id="panel-register">/);
});

test('legacy auth URL redirects to the single branded login page and preserves OAuth/recovery state', () => {
  const auth = readFileSync(new URL('../auth.html', import.meta.url), 'utf8');
  const login = readFileSync(new URL('../login.html', import.meta.url), 'utf8');
  const signup = readFileSync(new URL('../signup.html', import.meta.url), 'utf8');
  assert.match(auth, /window\.location\.replace\(destination\)/);
  assert.match(auth, /window\.location\.search \+ window\.location\.hash/);
  assert.doesNotMatch(auth, /class="switcher"|id="panel-login"|id="panel-register"/);
  assert.match(login, /<title>PRIME CBT — Sign In<\/title>/);
  assert.match(login, /id="panel-login"/);
  assert.match(login, /Continue with Google/);
  assert.match(login, /forgotForm/);
  assert.match(signup, /<title>PRIME CBT — Create Account<\/title>/);
  assert.match(signup, /<body data-auth-mode="register">/);
});

// Auth routing regression coverage protects the original separate sign-in and sign-up entry points.

test('Home Academic Snapshot paginates all saved practice results before showing the question total', () => {
  const start = home.indexOf('async function sumAllPracticeQuestions(userId)');
  const end = home.indexOf('async function initAcademicSnapshot(user, profilePromise)', start);
  const loader = home.slice(start, end);
  assert.ok(start >= 0 && end > start, 'expected the paginated practice total loader');
  assert.match(loader, /const pageSize = 1000/);
  assert.match(loader, /\.order\('id', \{ ascending: true \}\)/);
  assert.match(loader, /\.range\(offset, offset \+ pageSize - 1\)/);
  assert.match(loader, /if \(rows\.length < pageSize\) break/);
  assert.match(loader, /offset \+= pageSize/);
  const snapshot = home.slice(end, home.indexOf('// ----- Continue learning', end));
  assert.match(snapshot, /sumAllPracticeQuestions\(user\.id\)/);
  assert.match(snapshot, /practiceQuestionTotal\.toLocaleString\(\)/);
  assert.doesNotMatch(snapshot, /from\('test_results'\)\.select\('total_questions'\)/);
});

test('PDF reader persists the last opened material pointer used by Home Continue Learning', () => {
  const reader = readFileSync(new URL('../pdf-reader.html', import.meta.url), 'utf8');
  const sync = reader.slice(reader.indexOf('async function syncReadingProgress()'), reader.indexOf('function queueProgressSync', reader.indexOf('async function syncReadingProgress()')));
  assert.match(sync, /localStorage\.setItem\('primecbt_last_material_' \+ user\.id/);
  assert.match(sync, /id: material\.id/);
  assert.match(sync, /title: material\.title/);
  assert.match(sync, /file_url: material\.file_url/);
  assert.match(home, /readJSON\('primecbt_last_material_' \+ user\.id, null\)/);
});


test('Home labels weak topics as recent and does not imply an unconnected campus feed is empty', () => {
  assert.ok(home.includes('<h3>Recent weak topics</h3>'));
  assert.match(home, /latest 500 persisted results/);
  assert.match(home, /Campus noticeboard is being prepared/);
  assert.match(home, /once your institution's announcement feed is connected/);
  assert.doesNotMatch(home, /No campus announcements yet/);
});


test('Home Quiz Challenges widget mounts only near the viewport and retains an unsupported-browser fallback', () => {
  const widget = readFileSync(new URL('../challenges-widget.js', import.meta.url), 'utf8');
  assert.match(widget, /new IntersectionObserver\(\(entries\) =>/);
  assert.match(widget, /rootMargin: "320px 0px"/);
  assert.match(widget, /observer\.unobserve\(entry\.target\)/);
  assert.match(widget, /if \(!\("IntersectionObserver" in window\)\)\s*\{\s*containers\.forEach\(mount\)/);
  assert.match(widget, /const liveRefresh = setInterval\(refreshHomeChallenges, 30000\)/);
  assert.match(widget, /container\.dataset\.loaded === "true"/);
});
