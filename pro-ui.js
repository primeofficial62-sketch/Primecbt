/* PRIME CBT is free for every authenticated user.
   Legacy subscription UI is intentionally disabled: no plan picker, upgrade modal,
   pricing screen, payment prompt, waitlist prompt, or subscription banner is exposed.
   Feature access is controlled by the server-side free-access entitlement. */
(function () {
  'use strict';
  var api = {
    init: function () { return Promise.resolve(null); },
    status: function () { return null; },
    refresh: function () { return Promise.resolve(null); },
    mount: function (el) { if (el) { el.hidden = true; el.replaceChildren(); } return null; }
  };
  window.PrimePro = api;
})();
