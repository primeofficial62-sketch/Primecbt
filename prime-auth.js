(function () {
  'use strict';
  if (window.PrimeAuth && window.PrimeAuth.client) return;

  var SUPABASE_URL = 'https://ibuqvaqlkpcqqreybiec.supabase.co';
  var SUPABASE_KEY = 'sb_publishable_N2zdA3sFJl0z5UwPBVeoQw_ACExpSEV';
  var STORAGE_KEY = 'sb-ibuqvaqlkpcqqreybiec-auth-token';

  if (!window.supabase || typeof window.supabase.createClient !== 'function') {
    console.error('[PrimeAuth] Supabase SDK did not load.');
    window.dispatchEvent(new CustomEvent('primeauth:error', { detail: 'Supabase SDK unavailable' }));
    return;
  }

  var client = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY, {
    auth: {
      autoRefreshToken: true,
      persistSession: true,
      detectSessionInUrl: true,
      storageKey: STORAGE_KEY,
      flowType: 'pkce'
    }
  });

  var resolveInitial;
  var initialSettled = false;
  var initialSession = new Promise(function (resolve) { resolveInitial = resolve; });
  var authSubscription = client.auth.onAuthStateChange(function (event, session) {
    if (!initialSettled && (event === 'INITIAL_SESSION' || event === 'SIGNED_IN' || event === 'SIGNED_OUT')) {
      initialSettled = true;
      resolveInitial({ event: event, session: session || null });
    }
  });

  function waitForInitialSession() {
    return Promise.race([
      initialSession,
      new Promise(function (resolve) {
        window.setTimeout(function () {
          client.auth.getSession().then(function (result) {
            resolve({ event: 'SESSION_FALLBACK', session: result.data && result.data.session || null, error: result.error || null });
          }).catch(function (error) {
            resolve({ event: 'SESSION_FALLBACK', session: null, error: error });
          });
        }, 8000);
      })
    ]);
  }

  function clearLegacySession() {
    try { window.localStorage.removeItem(STORAGE_KEY); } catch (error) {}
    try { window.sessionStorage.removeItem(STORAGE_KEY); } catch (error) {}
    try { window.localStorage.removeItem('supabase.auth.token'); } catch (error) {}
    try { window.sessionStorage.removeItem('supabase.auth.token'); } catch (error) {}
  }

  window.PrimeAuth = {
    client: client,
    waitForInitialSession: waitForInitialSession,
    clearLegacySession: clearLegacySession,
    subscription: authSubscription && authSubscription.data && authSubscription.data.subscription || null
  };
  window.supabaseClient = client;
})();
