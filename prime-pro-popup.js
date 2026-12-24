(function () {
  'use strict';
  var started = false, client = null, entry = null, popupKey = '', inFlightUser = '', entryBound = false;

  async function startForUser(user) {
    if (!user || !client || !window.PrimePro) {
      if (entry) entry.hidden = true;
      return;
    }
    var userId = String(user.id || '');
    if (!userId || started || inFlightUser === userId) return;
    popupKey = 'prime_pro_intro_seen:' + userId;
    try {
      if (localStorage.getItem(popupKey) === '1') {
        started = true;
        return;
      }
    } catch (e) { /* session lock below still prevents repeated openings */ }

    started = true;
    inFlightUser = userId;
    if (entry) entry.hidden = true;
    try {
      var gate = await client.rpc('prime_pro_popup_status');
      if (gate.error) throw gate.error;
      var access = gate.data || {};
      if (access.enabled !== true || access.allowed !== true) return;

      // Persist before any UI work. INITIAL_SESSION/SIGNED_IN can both fire
      // during one visit, and returning to Home must never replay this intro.
      try { localStorage.setItem(popupKey, '1'); } catch (e) { /* best effort */ }
      await window.PrimePro.init(client, { intro: false });
      if (entry) {
        entry.hidden = false;
        if (!entryBound) {
          entryBound = true;
          entry.addEventListener('click', function () {
            var dropdown = document.getElementById('profileDropdown');
            if (dropdown) dropdown.hidden = true;
            window.PrimePro.openPlans();
          });
        }
      }
      await window.PrimePro.openPlans();
    } catch (error) {
      if (entry) entry.hidden = true;
      console.warn('[PRIME CBT private plan preview] Access check failed; popup remains hidden.', error);
    } finally {
      inFlightUser = '';
    }
  }

  function boot() {
    if (started) return;
    client = window.PrimeAuth && window.PrimeAuth.client;
    entry = document.getElementById('primeGoProEntry');
    if (!client || !entry || !window.PrimePro) return false;
    entry.hidden = true;
    client.auth.getUser().then(function (result) {
      if (result.data && result.data.user) startForUser(result.data.user);
    }).catch(function () { entry.hidden = true; });
    client.auth.onAuthStateChange(function (event, session) {
      if ((event === 'SIGNED_IN' || event === 'INITIAL_SESSION') && session && session.user) {
        startForUser(session.user);
      }
      if (event === 'SIGNED_OUT') {
        started = false;
        inFlightUser = '';
        popupKey = '';
        entry.hidden = true;
      }
    });
    return true;
  }

  function waitForApp() {
    var attempts = 0;
    var timer = setInterval(function () {
      attempts += 1;
      if (boot() || attempts >= 40) clearInterval(timer);
    }, 250);
  }
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', waitForApp, { once: true });
  } else {
    waitForApp();
  }
})();