import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const read = (name) => readFileSync(new URL("../" + name, import.meta.url), "utf8");

test("PRIME EXAMS has a dedicated candidate registration page", () => {
  const page = read("exam-signup.html");
  assert.match(page, /PRIME EXAMS · Candidate registration/);
  assert.match(page, /id="candidateForm"/);
  assert.match(page, /id="fullName"/);
  assert.match(page, /id="email"/);
  assert.match(page, /id="password"/);
  assert.match(page, /id="confirmPassword"/);
  assert.match(page, /id="terms"/);
});

test("candidate registration supports the external examination choices as multi-select", () => {
  const page = read("exam-signup.html");
  for (const exam of ["JAMB", "WAEC", "NECO", "NABTEB", "GCE", "POST_UTME"]) {
    assert.match(page, new RegExp('name="exams" value="' + exam + '"'));
  }
  assert.match(page, /input\[name="exams"\]:checked/);
  assert.match(page, /if \(!exams\.length\)/);
});

test("candidate signup is tagged for External Exams and persists only to its dedicated profile table", () => {
  const page = read("exam-signup.html");
  assert.match(page, /prime_experience:\s*'external_exams'/);
  assert.match(page, /pathway:\s*'exam_preparation'/);
  assert.match(page, /requested_account_role:\s*'candidate'/);
  assert.match(page, /from\('external_exam_profiles'\)\.upsert/);
  assert.match(page, /user_id:\s*user\.id/);
  assert.match(page, /exam_interests:\s*interests/);
  assert.doesNotMatch(page, /from\('profiles'\)/);
});

test("candidate registration does not ask for Campus-only academic fields", () => {
  const page = read("exam-signup.html");
  for (const field of ["matric", "department", "college", "institution", "university", "level"]) {
    assert.doesNotMatch(page, new RegExp('id="' + field + '"|name="' + field + '"', "i"));
  }
  assert.doesNotMatch(page, /requested_account_role:\s*'student'/);
});

test("candidate email verification returns to its own registration flow", () => {
  const page = read("exam-signup.html");
  const callback = read("auth.html");
  assert.match(page, /verifyOtp\(\{email:pendingVerifyEmail,token:code,type:'signup'\}\)/);
  assert.doesNotMatch(page, /emailRedirectTo/);
  assert.match(page, /const CODE_LENGTH=6/);
  assert.match(callback, /legacyMeta\.prime_experience === 'external_exams' && legacyMeta\.pathway === 'exam_preparation'/);
  assert.match(callback, /window\.location\.replace\('\/exam-signup\.html\?verified=1'\)/);
});

test("PRIME CAMPUS registration contract remains unchanged", () => {
  const campus = read("signup.html");
  assert.match(campus, /pathway: 'institutional_learning'/);
  assert.match(campus, /prime_experience: 'university_learning'/);
  assert.match(campus, /requested_account_role: requestedRole/);
  assert.match(campus, /auth\.signUp\(/);
});

test("division chooser displays university and examination logos inside visible circular frames", () => {
  const chooser = read("get-started.html");
  const examsCard = chooser.slice(chooser.indexOf('<article class="choice exams">'));
  assert.match(examsCard, /href="\/exam-signup\.html"/);
  assert.match(examsCard, /href="\/exam-login\.html">Sign in/);
  assert.match(chooser, /FUNAAB and other universities/);
  assert.match(chooser, /JAMB, WAEC, NECO and NABTEB/);
  for (const logo of ["funaab.edu.ng", "ui.edu.ng", "unilag.edu.ng", "oauife.edu.ng", "unn.edu.ng", "domain=jamb.gov.ng", "waecinternational.org/timetable/images/logo.png", "ssceexternal.neco.gov.ng/assets/neco-logo.df6f9256.png", "nabteb.gov.ng/wp-content/uploads/2025/09/logo.png"]) {
    assert.ok(chooser.includes(logo), "missing institution or examination logo source: " + logo);
  }
  assert.match(chooser, /border-radius:50%/);
  assert.match(chooser, /object-fit:contain/);
  assert.match(chooser, /overflow:hidden/);
  assert.match(chooser, /\.logo-stack\{[^}]*flex-wrap:wrap/);
  assert.match(chooser, /\.logo-badge img\{[^}]*border-radius:50%/);
  assert.match(chooser, /\.logo-badge img\{[^}]*object-fit:contain/);
  assert.match(chooser, /\.logo-badge\{[^}]*margin:0/);
  assert.match(chooser, /title="JAMB"><img[^>]*onerror="this.hidden=true;this.nextElementSibling.hidden=false"><span class="logo-fallback">JAMB<\/span>/, "JAMB has its own image and branded circular fallback when the image fails");
  assert.match(chooser, /logo-badge img\[hidden\]\+\.logo-fallback/);
  assert.match(chooser, /\.logo-badge \.logo-fallback\.always\{display:grid\}/);
  assert.match(examsCard, /logo-badge/);
  assert.doesNotMatch(examsCard, /href="\/login\.html"/);
});