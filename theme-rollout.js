(function () {
  'use strict';
  var PREVIEW_CLASS = 'prime-theme-preview';
  var ENDPOINT = '/api/theme-rollout';
  var busy = false;

  function accessToken() {
    try {
      var raw = localStorage.getItem('sb-ibuqvaqlkpcqqreybiec-auth-token');
      if (!raw) return '';
      var session = JSON.parse(raw);
      return session && (session.access_token || (session.currentSession && session.currentSession.access_token)) || '';
    } catch (_) {}
    return '';
  }

  function loadThemeStylesheet() {
    if (document.getElementById('prime-theme-rollout-styles')) return;
    var link = document.createElement('link');
    link.id = 'prime-theme-rollout-styles';
    link.rel = 'stylesheet';
    link.href = '/theme-rollout.css?v=3';
    document.head.appendChild(link);
  }

  function apply(enabled) {
    document.documentElement.classList.toggle(PREVIEW_CLASS, enabled === true);
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', enabled ? '#0D0D0D' : (meta.getAttribute('data-prime-original') || meta.content));
  }

  async function refresh() {
    if (busy) return;
    busy = true;
    try {
      var token = accessToken();
      if (!token) { apply(false); return; }
      var response = await fetch(ENDPOINT, { method: 'GET', headers: { Authorization: 'Bearer ' + token }, cache: 'no-store', credentials: 'same-origin' });
      if (!response.ok) { apply(false); return; }
      var result = await response.json();
      apply(result && result.enabled === true);
    } catch (_) { apply(false); }
    finally { busy = false; }
  }

  var meta = document.querySelector('meta[name="theme-color"]');
  if (meta && !meta.hasAttribute('data-prime-original')) meta.setAttribute('data-prime-original', meta.content);
  loadThemeStylesheet();
  refresh();
  window.addEventListener('storage', refresh);
  document.addEventListener('visibilitychange', function () { if (!document.hidden) refresh(); });
})();
