(function () {
  // Never block the login page or the admin panel.
  if (/(^|\/)(auth|admin)(\.html)?\/?$/i.test(location.pathname)) return;

  var overlay = null, wasBlocked = false, timer = null;
  function token() {
    try {
      var key = Object.keys(localStorage).find(function (name) {
        return /^sb-ndwoatgzmrsvedvgbrpe-auth-token$/.test(name);
      });
      var session = key ? JSON.parse(localStorage.getItem(key) || 'null') : null;
      return (session && (session.access_token || (session.currentSession && session.currentSession.access_token))) || null;
    } catch (e) { return null; }
  }
  async function call() {
    var headers = {};
    var accessToken = token();
    if (accessToken) headers.Authorization = 'Bearer ' + accessToken;
    var response = await fetch('/api/site-access', { method: 'GET', headers: headers, cache: 'no-store' });
    if (!response.ok) throw new Error('Maintenance check failed: ' + response.status);
    return response.json();
  }
  function show(message) {
    if (!overlay) {
      overlay = document.createElement('div');
      overlay.style.cssText = 'position:fixed;inset:0;z-index:2147483647;background:#060b1a;color:#fff;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;padding:24px;font-family:Inter,system-ui,sans-serif';
      overlay.innerHTML = '<div style="font-size:44px;margin-bottom:14px">🛠️</div><h1 style="font-size:26px;margin:0 0 10px">Under maintenance</h1><p id="mg-msg" style="opacity:.75;max-width:320px;margin:0 0 24px;line-height:1.5"></p><a href="auth.html" style="color:#31D3A2;font-size:14px;text-decoration:none">Team login</a>';
      document.documentElement.appendChild(overlay);
      document.documentElement.style.overflow = 'hidden';
    }
    overlay.querySelector('#mg-msg').textContent = message || 'PRIME CBT is temporarily undergoing maintenance. Please check back shortly.';
  }
  function hide() {
    if (overlay) { overlay.remove(); overlay = null; document.documentElement.style.overflow = ''; }
  }
  async function check() {
    try {
      var data = await call();
      if (data && data.maintenance && !data.allowed) { wasBlocked = true; show(data.message); }
      else { hide(); if (wasBlocked) location.reload(); wasBlocked = false; }
    } catch (error) {
      // Keep the existing fail-open behaviour if the access endpoint is unreachable.
    }
  }
  check();
  timer = setInterval(check, 60000);
  document.addEventListener('visibilitychange', function () { if (!document.hidden) check(); });
})();
