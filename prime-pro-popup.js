(function () {
  'use strict';
  var startedUser = '', client = null, entry = null, inFlightUser = '', entryBound = false;

  async function startForUser(user) {
    if (!user || !client || !window.PrimePro) {
      if (entry) entry.hidden = true;
      return;
    }
    var userId = String(user.id || '');
    if (!userId || startedUser === userId || inFlightUser === userId) return;
    inFlightUser = userId;
    var popupKey = 'prime_pro_intro_seen:' + userId;
    try {
      var gate = await client.rpc('prime_pro_popup_status');
      if (gate.error) throw gate.error;
      var access = gate.data || {};
      if (access.enabled !== true || access.allowed !== true) {
        if (entry) entry.hidden = true;
        startedUser = userId;
        return;
      }

      // The dropdown entry is a persistent route to the dedicated Premium page.
      // It is independent of the one-time introductory popup state.
      await window.PrimePro.init(client, { intro: false });
      if (entry) {
        entry.hidden = false;
        if (!entryBound) {
          entryBound = true;
          entry.addEventListener('click', function () {
            var dropdown = document.getElementById('profileDropdown');
            if (dropdown) dropdown.hidden = true;
            window.location.assign('/premium.html');
          });
        }
      }

      var introSeen = false;
      try { introSeen = localStorage.getItem(popupKey) === '1'; } catch (e) {}
      startedUser = userId;
      if (introSeen) return;

      // Persist before opening so INITIAL_SESSION/SIGNED_IN and page revisits
      // cannot replay the introductory sheet. The page remains reachable above.
      try { localStorage.setItem(popupKey, '1'); } catch (e) {}
      await window.PrimePro.openPlans();
    } catch (error) {
      if (entry) entry.hidden = true;
      console.warn('[PRIME CBT Premium] Access check failed; dropdown entry remains hidden.', error);
    } finally {
      inFlightUser = '';
    }
  }

  function boot() {
    if (startedUser) return true;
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
        startedUser = '';
        inFlightUser = '';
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
