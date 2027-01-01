/* PRIME CBT Home-only student profile reminder.
   Uses the shared PRIME Auth client and the D1-backed /api/student-profile endpoint.
   Profile completion is optional and never blocks courses, Practice or Materials. */
(function () {
  'use strict';
  if (window.__primeHomeProfileReminder || window.PROFILE_REMINDER_OFF) return;
  if (!/\/home(?:\.html)?\/?$/i.test(location.pathname)) return;
  window.__primeHomeProfileReminder = true;
  const empty = value => !value || !String(value).trim();
  async function start() {
    const auth = window.PrimeAuth;
    if (!auth || !auth.client) return;
    const ready = typeof auth.waitForInitialSession === 'function'
      ? await auth.waitForInitialSession() : null;
    const session = ready && ready.session;
    if (!session || !session.access_token) return;
    const response = await fetch('/api/student-profile', {
      headers: { Authorization: 'Bearer ' + session.access_token },
      cache: 'no-store'
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok || !data.profile) return;
    const profile = data.profile;
    const missing = [
      profile.institution_id, profile.faculty_id, profile.department_id,
      profile.programme_id, profile.academic_level_id
    ].some(empty);
    if (!missing || document.getElementById('primeProfileReminder')) return;
    const overlay = document.createElement('div');
    overlay.id = 'primeProfileReminder';
    overlay.innerHTML = '<section role="dialog" aria-modal="true" aria-labelledby="primeProfileReminderTitle">' +
      '<button type="button" aria-label="Close">×</button><div class="mark">✦</div>' +
      '<p class="eyebrow">STUDENT PROFILE</p><h2 id="primeProfileReminderTitle">Complete your student profile</h2>' +
      '<p>Add your academic details to personalise your PRIME CBT experience. This is optional and will not restrict your courses, Practice or Materials.</p>' +
      '<a href="/profile.html">Complete profile</a><button type="button" class="later">Maybe later</button></section>';
    const style = document.createElement('style');
    style.textContent = '#primeProfileReminder{position:fixed;inset:0;z-index:99980;display:grid;place-items:center;padding:18px;background:rgba(7,13,28,.88)}#primeProfileReminder section{position:relative;width:min(100%,420px);padding:30px 24px;border:1px solid #273852;border-radius:22px;background:#10192B;color:#F5F8FF;text-align:center}#primeProfileReminder section>button:first-child{position:absolute;right:12px;top:10px;background:transparent;color:#9BAAC0;font-size:25px}#primeProfileReminder .mark{display:grid;place-items:center;width:48px;height:48px;margin:0 auto 12px;border-radius:15px;background:#31D3A2;color:#070D1C;font-size:25px}#primeProfileReminder .eyebrow{color:#31D3A2;font-size:11px;font-weight:800;letter-spacing:.14em}#primeProfileReminder h2{font-size:23px;margin:8px 0}#primeProfileReminder p:not(.eyebrow){color:#AAB7CB;line-height:1.6}#primeProfileReminder a{display:block;margin-top:20px;padding:14px;border-radius:12px;background:#31D3A2;color:#070D1C;text-decoration:none;font-weight:800}#primeProfileReminder .later{margin-top:12px;padding:10px 16px;background:transparent;color:#AAB7CB}';
    document.head.appendChild(style);
    document.body.appendChild(overlay);
    const close = () => { try { sessionStorage.setItem('prime_profile_prompt_dismissed','1'); } catch (_) {} overlay.remove(); };
    overlay.querySelector('section>button:first-child').addEventListener('click', close);
    overlay.querySelector('.later').addEventListener('click', close);
    overlay.addEventListener('click', event => { if (event.target === overlay) close(); });
  }
  function run() {
    try { if (sessionStorage.getItem('prime_profile_prompt_dismissed') === '1') return; } catch (_) {}
    start().catch(error => console.warn('[PRIME profile prompt]', error));
  }
  if (document.readyState === 'complete') setTimeout(run, 800);
  else window.addEventListener('load', () => setTimeout(run, 800), { once: true });
})();