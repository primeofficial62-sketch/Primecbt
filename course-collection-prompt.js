/*!
 * PRIME-CBT — D1-backed course-selection nudge.
 * Official course records and student selections are owned by D1.
 * Turso supplies approved academic offerings; this script never writes to Supabase public tables.
 */
(function () {
  'use strict';
  if (window.__primeCourseCollectionStarted) return;
  window.__primeCourseCollectionStarted = true;

  const STYLE_ID = 'prime-course-selection-nudge-style';
  const SESSION_KEY = 'primeCourseSelectionNudgeDismissed';

  async function api(path) {
    const auth = window.PrimeAuth && window.PrimeAuth.client;
    if (!auth || !auth.auth) throw new Error('Authentication is not ready.');
    const result = await auth.auth.getSession();
    const token = result.data && result.data.session && result.data.session.access_token;
    if (result.error || !token) throw new Error('Your session has expired.');
    const response = await fetch(path, {
      cache: 'no-store',
      headers: { authorization: 'Bearer ' + token }
    });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(payload.error || 'Course selection is temporarily unavailable.');
    return payload;
  }

  function addStyles() {
    if (document.getElementById(STYLE_ID)) return;
    const style = document.createElement('style');
    style.id = STYLE_ID;
    style.textContent = `
      .prime-course-nudge{position:fixed;inset:0;z-index:10020;display:flex;align-items:center;justify-content:center;padding:18px;background:rgba(3,8,19,.78);backdrop-filter:blur(8px)}
      .prime-course-nudge__card{width:min(100%,480px);padding:24px;border:1px solid rgba(49,211,162,.22);border-radius:22px;background:#10182B;color:#F1F5FF;box-shadow:0 24px 70px rgba(0,0,0,.45);font-family:Inter,system-ui,sans-serif}
      .prime-course-nudge__eyebrow{margin:0 0 8px;color:#31D3A2;font-size:11px;font-weight:800;letter-spacing:.12em;text-transform:uppercase}
      .prime-course-nudge__title{margin:0 0 10px;font-size:23px;line-height:1.2;font-weight:800}
      .prime-course-nudge__copy{margin:0 0 18px;color:#B8C4D8;font-size:14px;line-height:1.6}
      .prime-course-nudge__actions{display:grid;gap:9px}
      .prime-course-nudge__primary,.prime-course-nudge__later{min-height:46px;border-radius:12px;font:700 14px Inter,system-ui,sans-serif;cursor:pointer}
      .prime-course-nudge__primary{border:0;background:#31D3A2;color:#07151B}
      .prime-course-nudge__later{border:1px solid #31405B;background:#17243A;color:#C6D1E4}
      .prime-course-nudge button:focus-visible{outline:2px solid #31D3A2;outline-offset:3px}
    `;
    document.head.appendChild(style);
  }

  function showNudge() {
    addStyles();
    const overlay = document.createElement('div');
    overlay.className = 'prime-course-nudge';
    overlay.setAttribute('role', 'presentation');
    const card = document.createElement('section');
    card.className = 'prime-course-nudge__card';
    card.setAttribute('role', 'dialog');
    card.setAttribute('aria-modal', 'true');
    card.setAttribute('aria-labelledby', 'primeCourseNudgeTitle');

    const eyebrow = document.createElement('p');
    eyebrow.className = 'prime-course-nudge__eyebrow';
    eyebrow.textContent = 'Your academic space';
    const title = document.createElement('h2');
    title.className = 'prime-course-nudge__title';
    title.id = 'primeCourseNudgeTitle';
    title.textContent = 'Choose your official courses';
    const copy = document.createElement('p');
    copy.className = 'prime-course-nudge__copy';
    copy.textContent = 'Your department’s approved course list is ready. Select the courses you are taking so PRIME CBT can organise your practice and examination experience.';
    const actions = document.createElement('div');
    actions.className = 'prime-course-nudge__actions';
    const open = document.createElement('button');
    open.type = 'button';
    open.className = 'prime-course-nudge__primary';
    open.textContent = 'Open My Courses';
    open.addEventListener('click', () => { window.location.href = '/my-courses.html'; });
    const later = document.createElement('button');
    later.type = 'button';
    later.className = 'prime-course-nudge__later';
    later.textContent = 'Maybe later';
    later.addEventListener('click', () => {
      try { sessionStorage.setItem(SESSION_KEY, '1'); } catch (_) {}
      overlay.remove();
    });
    actions.append(open, later);
    card.append(eyebrow, title, copy, actions);
    overlay.appendChild(card);
    overlay.addEventListener('click', event => {
      if (event.target === overlay) {
        try { sessionStorage.setItem(SESSION_KEY, '1'); } catch (_) {}
        overlay.remove();
      }
    });
    document.body.appendChild(overlay);
    open.focus();
  }

  async function init() {
    try {
      if (sessionStorage.getItem(SESSION_KEY)) return;
      const [profileResult, selections] = await Promise.all([
        api('/api/student-profile'),
        api('/api/student-course-selections')
      ]);
      const profile = profileResult.profile || {};
      if (!profile.institution_id || !profile.department_id || !profile.academic_level_id) return;
      if ((selections.selected || []).length > 0) return;
      if ((selections.courses || []).length === 0) return;
      showNudge();
    } catch (error) {
      console.warn('[PRIME course selection nudge]', error?.message || String(error));
    }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init, { once: true });
  else init();
})();
