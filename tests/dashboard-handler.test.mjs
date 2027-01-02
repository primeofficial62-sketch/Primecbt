import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const [dashboard, worker, home, profile, nav, studentProfile, academicDirectory, referrals, academicCourses, materialsCatalog, practiceQuestions, practiceResults, studentCourseSelections, checkins, checkinUi, checkinMigration] = await Promise.all([
  readFile(new URL('../src/handlers/dashboard.mjs', import.meta.url), 'utf8'),
  readFile(new URL('../src/index.mjs', import.meta.url), 'utf8'),
  readFile(new URL('../home.html', import.meta.url), 'utf8'),
  readFile(new URL('../profile.html', import.meta.url), 'utf8'),
  readFile(new URL('../nav.js', import.meta.url), 'utf8'),
  readFile(new URL('../src/handlers/student-profile.mjs', import.meta.url), 'utf8'),
  readFile(new URL('../src/handlers/academic-directory.mjs', import.meta.url), 'utf8'),
  readFile(new URL('../src/handlers/referrals.mjs', import.meta.url), 'utf8'),
  readFile(new URL('../src/handlers/academic-courses.mjs', import.meta.url), 'utf8'),
  readFile(new URL('../src/handlers/materials-catalog.mjs', import.meta.url), 'utf8'),
  readFile(new URL('../src/handlers/practice-questions.mjs', import.meta.url), 'utf8'),
  readFile(new URL('../src/handlers/practice-results.mjs', import.meta.url), 'utf8'),
  readFile(new URL('../src/handlers/student-course-selections.mjs', import.meta.url), 'utf8'),
  readFile(new URL('../src/handlers/check-ins.mjs', import.meta.url), 'utf8'),
  readFile(new URL('../daily-checkin.js', import.meta.url), 'utf8'),
  readFile(new URL('../migrations/0024_daily_checkins.sql', import.meta.url), 'utf8')
]);

test('Home dashboard data is owned by D1 and verified through the current Supabase Auth project', () => {
  assert.match(dashboard, /ndwoatgzmrsvedvgbrpe\.supabase\.co/);
  assert.doesNotMatch(dashboard, /ibuqvaqlkpcqqreybiec/);
  for (const table of ['student_profiles','student_course_selections','permanent_exam_attempts','notifications','subscriptions']) {
    assert.ok(dashboard.includes(table), 'dashboard must read ' + table + ' from D1');
  }
  assert.match(dashboard, /Authorization: "Bearer " \+ token/);
});

test('Worker exposes the authenticated D1 dashboard endpoint', () => {
  assert.match(worker, /import \{ handleDashboard \} from "\.\/handlers\/dashboard\.mjs"/);
  assert.match(worker, /incomingUrl\.pathname === "\/api\/dashboard"/);
  assert.doesNotMatch(worker, /ibuqvaqlkpcqqreybiec|sb_publishable_N2zd/);
});

test('Home uses shared Auth and Worker APIs instead of retired direct PostgREST tables', () => {
  assert.match(home, /\/prime-auth\.js/);
  assert.match(home, /\/api\/dashboard/);
  assert.doesNotMatch(home, /ibuqvaqlkpcqqreybiec/);
  assert.doesNotMatch(home, /(?:supabaseClient|client)\.from\(/);
  assert.doesNotMatch(home, /(?:supabaseClient|client)\.rpc\(/);
});

test('Student Profile uses D1 dashboard data and the shared Auth client', () => {
  assert.match(profile, /\/prime-auth\.js/);
  assert.match(profile, /PrimeAuth\.waitForInitialSession/);
  assert.match(profile, /api\('\/api\/dashboard'\)/);
  assert.doesNotMatch(profile, /ibuqvaqlkpcqqreybiec|\.from\(|\.rpc\(|createClient\(/);
});

test('Shared navigation never creates or reads a session for the retired Supabase project', () => {
  assert.match(nav, /PrimeAuth\.waitForInitialSession/);
  assert.match(nav, /window\.PrimeAuth && window\.PrimeAuth\.client/);
  assert.doesNotMatch(nav, /ibuqvaqlkpcqqreybiec|sb_publishable_N2zd|createClient\(/);
});

test('D1-backed profile and referral APIs verify the current Auth project while academic directory stays public', () => {
  for (const source of [studentProfile, referrals]) {
    assert.match(source, /ndwoatgzmrsvedvgbrpe\\.supabase\\.co/);
    assert.match(source, /SUPABASE_AUTH_URL \\|\\| AUTH_URL/);
    assert.doesNotMatch(source, /env\\.SUPABASE_URL|env\\.SUPABASE_PUBLISHABLE_KEY|ibuqvaqlkpcqqreybiec/);
  }
  assert.match(academicDirectory, /request.method !== "GET"/);
  assert.match(academicDirectory, /env.DB.prepare/);
  assert.match(academicDirectory, /FROM institutions WHERE status='active'/);
  assert.doesNotMatch(academicDirectory, /SUPABASE|supabase\\.co|authenticate\\(request, env\\)/);
});

test('Academic, Materials and Practice D1 APIs cannot use retired project URL or publishable-key fallbacks', () => {
  for (const source of [academicCourses, materialsCatalog, practiceQuestions, practiceResults, studentCourseSelections]) {
    assert.match(source, /ndwoatgzmrsvedvgbrpe\.supabase\.co/);
    assert.doesNotMatch(source, /ibuqvaqlkpcqqreybiec|env\.SUPABASE_URL|env\.SUPABASE_PUBLISHABLE_KEY/);
  }
});

test('Daily Check-in uses D1 and the current shared Auth client only', () => {
  assert.match(checkins, /daily_checkins/);
  assert.match(checkins, /Africa\/Lagos/);
  assert.match(checkins, /ndwoatgzmrsvedvgbrpe\.supabase\.co/);
  assert.ok(!checkins.includes('ibuqvaqlkpcqqreybiec'));
  assert.ok(!checkins.includes('env.SUPABASE_URL'));
  assert.ok(!checkins.includes('/rest/v1/rpc'));
  assert.match(checkinUi, /ensureSharedAuth/);
  assert.match(checkinUi, /waitForInitialSession/);
  assert.doesNotMatch(checkinUi, /ibuqvaqlkpcqqreybiec|sb-ibuqvaqlkpcqqreybiec-auth-token/);
  assert.match(checkinMigration, /UNIQUE \(auth_user_id, checkin_date\)/);
});
