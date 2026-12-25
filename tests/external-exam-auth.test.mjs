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
  assert.doesNotMatch(exams,/whatsapp/i);
  assert.doesNotMatch(exams,/wa\\.me/i);
  assert.ok(!exams.includes("WAEC GCE"));
});

test("Google sign-in failures are caught and the control is restored", () => {
  const page=read("exam-login.html");
  assert.ok(page.includes('catch(err){notice(err.message||"Google sign-in could not start.","error");}'));
  assert.ok(page.includes('finally{busy=false;setBusy($("google"),false,"Continue with Google");}'));
});
