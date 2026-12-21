/* PRIME CBT shared browser authentication.
 * One client configuration and one session store for every page that loads this file.
 * Supabase Auth owns refresh, persistence and OAuth callback processing.
 */
(function (w) {
  'use strict';
  if (w.PrimeAuth && w.PrimeAuth.client) return;
  if (!w.supabase || typeof w.supabase.createClient !== 'function') {
    throw new Error('PRIME CBT Supabase SDK is unavailable.');
  }
  var URL = 'https://ibuqvaqlkpcqqreybiec.supabase.co';
  var KEY = 'sb_publishable_N2zdA3sFJl0z5UwPBVeoQw_ACExpSEV';
  var TOKEN_KEY = 'sb-ibuqvaqlkpcqqreybiec-auth-token';

  // Migrate a legacy tab-only session once, then use localStorage consistently.
  try {
    if (!w.localStorage.getItem(TOKEN_KEY)) {
      var legacy = w.sessionStorage.getItem(TOKEN_KEY);
      if (legacy) w.localStorage.setItem(TOKEN_KEY, legacy);
    }
    w.sessionStorage.removeItem(TOKEN_KEY);
  } catch (error) {
    console.warn('[PrimeAuth] Session-store migration was unavailable:', error);
  }

  var client = w.supabase.createClient(URL, KEY, {
    auth: {
      storage: w.localStorage,
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true,
      flowType: 'pkce'
    }
  });
  var initialSessionPromise = new Promise(function (resolve) {
    var subscription = client.auth.onAuthStateChange(function (event, session) {
      if (event !== 'INITIAL_SESSION') return;
      subscription.data.subscription.unsubscribe();
      resolve({ session: session || null, error: null });
    });
  });

  w.PrimeAuth = {
    client: client,
    waitForInitialSession: function () { return initialSessionPromise; },
    requireSession: async function (loginUrl) {
      var initial = await initialSessionPromise;
      if (initial.error) throw initial.error;
      if (initial.session) return initial.session;
      var result = await client.auth.getSession();
      if (result.error) throw result.error;
      if (result.data && result.data.session) return result.data.session;
      w.location.replace(loginUrl || '/login.html');
      return null;
    },
    clearLegacySession: function () {
      try { w.localStorage.removeItem(TOKEN_KEY); } catch (_) {}
      try { w.sessionStorage.removeItem(TOKEN_KEY); } catch (_) {}
    }
  };
  w.supabaseClient = client;
})(window);
