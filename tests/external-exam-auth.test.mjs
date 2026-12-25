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
  assert.match(page, /resetPasswordForEmail\(email,\{redirectTo:location\.origin\+"\/exam-login\.html\?mode=recovery"\}\)/);
  assert.match(page, /auth\.updateUser\(\{password:p\}\)/);
  assert.match(page, /get\("mode"\)==="recovery"/);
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

test("email-verified candidate profiles continue into the candidate dashboard", () => {
  const signup=read("exam-signup.html");
  const callback=read("auth.html");
  assert.ok(callback.includes("window.location.replace('/exam-signup.html?verified=1')"));
  assert.ok(signup.includes("Your email is verified and your PRIME EXAMS candidate profile is saved. Opening your candidate dashboard"));
  assert.ok(signup.includes("window.location.replace('/exam-dashboard.html')"));
  assert.ok(!signup.includes("Candidate sign-in and dashboard access are being completed in the next phase"));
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
