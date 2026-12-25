import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
const read = (name) => readFileSync(new URL("../" + name, import.meta.url), "utf8");

test("PRIME EXAMS has a dedicated candidate sign-in page and division chooser entry", () => {
  const page=read("exam-login.html"), chooser=read("get-started.html");
  assert.match(chooser, /href="\/exam-login\.html">Sign in/);
  assert.match(page, /signInWithPassword/);
  assert.match(page, /signInWithOAuth\(\{provider:"google"/);
  assert.match(page, /external_exam_profiles/);
  assert.match(page, /from\("profiles"\)/);
});

test("candidate division is verified against RLS-protected profile rows, not user metadata", () => {
  const page=read("exam-login.html");
  assert.match(page, /from\("external_exam_profiles"\)\.select/);
  assert.match(page, /from\("profiles"\)\.select/);
  assert.match(page, /division\.kind==="campus"/);
  assert.match(page, /Your current session has been kept active/);
  assert.match(page, /division\.kind==="external"/);
  assert.match(page, /location\.replace\("\/exam-dashboard\.html"\)/);
});

test("Google-only new identities must complete a candidate profile before dashboard access", () => {
  const page=read("exam-login.html");
  assert.match(page, /external_exam_profiles"\)\.insert/);
  assert.match(page, /Select at least one examination/);
  assert.match(page, /Complete candidate profile/);
});

test("candidate password recovery returns to the PRIME EXAMS page and updates password", () => {
  const page=read("exam-login.html");
  assert.match(page, /resetPasswordForEmail\(email\)/);
  assert.match(page, /verifyOtp\(\{email:pendingResetEmail,token:code,type:"recovery"\}\)/);
  assert.match(page, /Send password reset code/);
  assert.match(page, /auth\.updateUser\(\{password:p\}\)/);
  assert.match(page, /get\("mode"\)==="recovery"/);
});

test("unverified candidate sign-in can request and verify a six-digit signup code", () => {
  const page=read("exam-login.html");
  assert.match(page, /resend\(\{type:"signup",email\}\)/);
  assert.match(page, /verifyOtp\(\{email:pendingVerifyEmail,token:code,type:"signup"\}\)/);
  assert.match(page, /const CODE_LENGTH=6/);
  assert.match(page, /resendSignupCode/);
});

test("candidate dashboard restores and verifies the candidate profile on every visit", () => {
  const page=read("exam-dashboard.html");
  assert.match(page, /auth\.getUser\(\)/);
  assert.match(page, /from\("external_exam_profiles"\)\.select/);
  assert.match(page, /auth\.signOut\(\)/);
  assert.match(page, /location\.replace\("\/exam-login\.html"\)/);
});


test("PRIME EXAMS chooser has no WhatsApp artwork and labels only the four displayed boards", () => {
  const chooser=read("get-started.html");
  const start=chooser.indexOf('<article class="choice exams">');
  const exams=chooser.slice(start,chooser.indexOf("</article>",start));
  assert.ok(exams.includes("domain=jamb.gov.ng"));
  assert.ok(exams.includes("JAMB, WAEC, NECO and NABTEB"));
  assert.ok(!exams.toLowerCase().includes("whatsapp"));
  assert.ok(!exams.includes("wa.me"));
  assert.ok(!exams.includes("WAEC GCE"));
});

test("Google sign-in failures are caught and the control is restored", () => {
  const page=read("exam-login.html");
  assert.ok(page.includes('catch(err){notice(err.message||"Google sign-in could not start.","error");}'));
  assert.ok(page.includes('finally{busy=false;setBusy($("google"),false,"Continue with Google");}'));
});

test("candidate registration uses six-digit email OTP instead of a verification link", () => {
  const signup=read("exam-signup.html");
  assert.match(signup, /const CODE_LENGTH=6/);
  assert.match(signup, /verifyOtp\(\{email:pendingVerifyEmail,token:code,type:'signup'\}\)/);
  assert.match(signup, /resend\(\{type:'signup',email:pendingVerifyEmail\}\)/);
  assert.match(signup, /Enter the six-digit code sent to your email address/);
  assert.ok(!signup.includes("emailRedirectTo"));
  assert.ok(!signup.includes("follow the verification link"));
  assert.ok(signup.includes("window.location.replace('/exam-dashboard.html')"));
});

test("immediately authenticated candidate registration enters the dashboard after profile save", () => {
  const signup=read("exam-signup.html");
  assert.ok(signup.includes("Your PRIME EXAMS account is ready. Opening your candidate dashboard"));
  assert.ok(signup.includes("window.location.replace('/exam-dashboard.html')"));
});

test("candidate dashboard handles logout safely and returns to candidate sign-in", () => {
  const dashboard=read("exam-dashboard.html");
  assert.ok(dashboard.includes("sb.auth.signOut()"));
  assert.ok(dashboard.includes('location.replace("/exam-login.html")'));
  assert.ok(dashboard.includes("button.disabled=true"));
});

test("candidate dashboard shows every supported exam type regardless of registration preferences", () => {
  const page=read("exam-dashboard.html");
  assert.match(page, /const allExams=Object\.keys\(examMeta\)/);
  assert.match(page, /YOUR PREFERENCE/);
  assert.match(page, /AVAILABLE/);
  assert.match(page, /allExams\.forEach/);
});
test("candidate dashboard uses desktop menu and mobile bottom navigation", () => {
  const page=read("exam-dashboard.html");
  assert.match(page, /class="menu-panel"/);
  assert.match(page, /id="menuToggle"/);
  assert.match(page, /class="mobile-nav"/);
  assert.match(page, /@media\(max-width:760px\)/);
});

test("PRIME EXAMS home uses a left-side desktop drawer and keeps mobile bottom navigation", () => {
  const page=read("exam-dashboard.html");
  assert.ok(page.indexOf('id="menuToggle"') < page.indexOf('class="brand"'));
  assert.match(page, /\.menu-panel\{position:fixed;z-index:60;left:0/);
  assert.match(page, /id="drawerScrim"/);
  assert.match(page, /class="mobile-nav"/);
  assert.match(page, /@media\(max-width:760px\)/);
});
test("PRIME EXAMS home has a richer hero and live candidate overview counts", () => {
  const page=read("exam-dashboard.html");
  assert.match(page, /Explore all exams/);
  assert.match(page, /id="statExamCount"/);
  assert.match(page, /id="statPreferenceCount"/);
  assert.match(page, /ALL EXAMS · ONE ACCOUNT/);
});


test("PRIME EXAMS dashboard uses a compact mobile-first layout with fixed bottom navigation", () => {
  const page=read("exam-dashboard.html");
  assert.match(page, /\.mobile-nav\{position:fixed/);
  assert.match(page, /grid-template-columns:repeat\(5,minmax\(0,1fr\)\)/);
  assert.match(page, /@media\(max-width:430px\)/);
  assert.match(page, /\.exam-list\{display:grid;grid-template-columns:repeat\(2,minmax\(0,1fr\)\)/);
  assert.match(page, /id="studyTools"/);
  assert.match(page, /id="candidateProfile"/);
});

test("candidate can select any exam type without restricting the other pathways", () => {
  const page=read("exam-dashboard.html");
  assert.match(page, /function selectExam\(key\)/);
  assert.match(page, /allExams\.forEach/);
  assert.match(page, /examMeta\[key\]/);
  assert.match(page, /Your exam preference does not restrict access/);
  for (const exam of ["JAMB","WAEC","NECO","NABTEB","GCE","POST_UTME"]) assert.ok(page.includes(exam));
});

test("mobile home quick access and profile use real page anchors, not fabricated feature routes", () => {
  const page=read("exam-dashboard.html");
  assert.match(page, /href="#examHeading"/);
  assert.match(page, /href="#studyTools"/);
  assert.match(page, /href="#candidateProfile"/);
  assert.match(page, /id="candidateEmail"/);
  assert.match(page, /auth\.getUser\(\)/);
});
