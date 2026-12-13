(function () {
  'use strict';
  var PREVIEW_CLASS = 'prime-theme-preview';
  // Restrict the staged palette to the five student tabs only.
  var STUDENT_PAGES = ['/home.html','/practice.html','/materials.html','/connect.html','/profile.html','/funaab-cbt-practice.html','/funaab-study-materials.html','/online-exam-practice.html','/home','/practice','/materials','/connect','/profile','/funaab-cbt-practice','/funaab-study-materials','/online-exam-practice'];
  var currentPath = (window.location.pathname || '/').replace(/\/+$/, '') || '/';
  var isStudentPage = STUDENT_PAGES.indexOf(currentPath) !== -1;
  var ENDPOINT = '/api/theme-rollout';
  var busy = false;
  var retryCount = 0;
  var maxRetries = 30;
  var retryTimer = null;

  function parseSession(raw) {
    if (!raw) return null;
    try { return JSON.parse(raw); } catch (_) {}
    // Some Supabase storage adapters encode the JSON value with a base64 prefix.
    if (raw.indexOf('base64-') === 0) {
      try {
        return JSON.parse(decodeURIComponent(escape(atob(raw.slice(7)))));
      } catch (_) {}
    }
    return null;
  }

  function accessToken() {
    // Find the active Supabase session even when the project ref differs by environment.
    try {
      var keys = [];
      var preferred = 'sb-ibuqvaqlkpcqqreybiec-auth-token';
      if (localStorage.getItem(preferred)) keys.push(preferred);
      for (var i = 0; i < localStorage.length; i++) {
        var key = localStorage.key(i);
        if (key && /-auth-token$/.test(key) && keys.indexOf(key) === -1) keys.push(key);
      }
      for (var k = 0; k < keys.length; k++) {
        var session = parseSession(localStorage.getItem(keys[k]));
        var token = session && (session.access_token ||
          (session.currentSession && session.currentSession.access_token) ||
          (session.session && session.session.access_token));
        if (token) return token;
      }
    } catch (_) {}
    return '';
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
      if (!response.ok) {
        apply(false);
        shouldRetry = true;
        return;
      }
      var result = await response.json();
      apply(result && result.enabled === true);
      // A false result may be a session still being restored; retry briefly, then stop.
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

  var meta = document.querySelector('meta[name="theme-color"]');
  if (meta && !meta.hasAttribute('data-prime-original')) meta.setAttribute('data-prime-original', meta.content);
  if (isStudentPage) {
    loadThemeStylesheet();
    refresh();
  } else {
    apply(false);
  }
  if (isStudentPage) {
    window.addEventListener('load', refresh);
    window.addEventListener('pageshow', refresh);
    window.addEventListener('storage', refresh);
    document.addEventListener('visibilitychange', function () {
      if (!document.hidden) { retryCount = 0; refresh(); }
    });
  }
})();
