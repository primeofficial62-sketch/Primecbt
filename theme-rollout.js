(function () {
  'use strict';
  var PREVIEW_CLASS = 'prime-theme-preview';
  // Restrict the staged palette to the five student tabs only.
  var STUDENT_PAGES = ['/home.html','/practice.html','/materials.html','/connect.html','/profile.html','/funaab-cbt-practice.html','/funaab-study-materials.html','/online-exam-practice.html','/home','/practice','/materials','/connect','/profile','/funaab-cbt-practice','/funaab-study-materials','/online-exam-practice'];
  var currentPath = (window.location.pathname || '/').replace(/\\/+$/, '') || '/';
  var isStudentPage = STUDENT_PAGES.indexOf(currentPath) !== -1;
  var ENDPOINT = '/api/theme-rollout';
  var busy = false;
  var retryCount = 0;
  var maxRetries = 30;
  var retryTimer = null;
  var lastObservedToken = null;

  function parseSession(raw) {
    if (!raw) return null;
    try { return JSON.parse(raw); } catch (_) {}
    // Some Supabase storage adapters encode the JSON value with a base64 prefix.
    if (raw.indexOf('base64-') === 0) {
      try { return JSON.parse(decodeURIComponent(escape(atob(raw.slice(7))))); } catch (_) {}
    }
    return null;
  }

  function accessToken() {
    // Use only this app's configured Supabase project session.
    try {
      var session = parseSession(localStorage.getItem('sb-ibuqvaqlkpcqqreybiec-auth-token'));
      return session && (session.access_token ||
        (session.currentSession && session.currentSession.access_token) ||
        (session.session && session.session.access_token)) || '';
    } catch (_) { return ''; }
  }

  function loadThemeStylesheet() {
    if (document.getElementById('prime-theme-rollout-styles')) return;
    var link = document.createElement('link');
    link.id = 'prime-theme-rollout-styles';
    link.rel = 'stylesheet';
    link.href = '/theme-rollout.css?v=11';
    document.head.appendChild(link);
  }

  function apply(enabled) {
    document.documentElement.classList.toggle(PREVIEW_CLASS, isStudentPage && enabled === true);
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', enabled ? '#050505' : (meta.getAttribute('data-prime-original') || meta.content));
  }

  function scheduleRetry() {
    if (retryTimer || retryCount >= maxRetries) return;
    retryCount += 1;
    retryTimer = window.setTimeout(function () {
      retryTimer = null;
      refresh();
    }, retryCount <= 10 ? 500 : 1000);
  }

  async function refresh() {
    if (busy) return;
    busy = true;
    var shouldRetry = false;
    apply(false);
    try {
      var token = accessToken();
      if (!token) {
        apply(false);
        shouldRetry = true;
        return;
      }
      var response = await fetch(ENDPOINT, {
        method: 'GET',
        headers: { Authorization: 'Bearer ' + token },
        cache: 'no-store',
        credentials: 'same-origin'
      });
      // Do not apply a response if the account changed during the request.
      if (token !== accessToken()) {
        apply(false);
        shouldRetry = true;
        return;
      }
      if (!response.ok) {
        apply(false);
        shouldRetry = true;
        return;
      }
      var result = await response.json();
      if (token !== accessToken()) {
        apply(false);
        shouldRetry = true;
        return;
      }
      apply(result && result.enabled === true);
      if (!(result && result.enabled === true)) shouldRetry = true;
      else retryCount = 0;
    } catch (_) {
      apply(false);
      shouldRetry = true;
    } finally {
      busy = false;
      if (shouldRetry) scheduleRetry();
    }
  }

  function observeSessionChange() {
    var token = accessToken();
    if (token === lastObservedToken) return;
    lastObservedToken = token;
    retryCount = 0;
    if (retryTimer) {
      window.clearTimeout(retryTimer);
      retryTimer = null;
    }
    // Same-tab localStorage writes do not emit a storage event in that tab.
    // Poll the project-scoped token to catch sign-out, account switches and refreshes.
    apply(false);
    if (token) refresh();
  }

  var meta = document.querySelector('meta[name="theme-color"]');
  if (meta && !meta.hasAttribute('data-prime-original')) meta.setAttribute('data-prime-original', meta.content);
  if (isStudentPage) {
    loadThemeStylesheet();
    lastObservedToken = accessToken();
    refresh();
  } else {
    apply(false);
  }
  if (isStudentPage) {
    window.addEventListener('load', refresh);
    window.addEventListener('pageshow', refresh);
    window.addEventListener('storage', observeSessionChange);
    document.addEventListener('visibilitychange', function () {
      if (!document.hidden) {
        observeSessionChange();
        retryCount = 0;
        refresh();
      }
    });
    // Supabase updates localStorage in the active tab without firing storage.
    window.setInterval(observeSessionChange, 500);
  }
})();
