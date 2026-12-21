/* Plan-tier badges are intentionally disabled.
   PRIME CBT gives every authenticated user the same full feature access.
   No Basic, Premium, Pro, or Unlimited labels are displayed in the interface. */
(function () {
  'use strict';
  ['topAvatar', 'menuAvatar'].forEach(function (id) {
    var el = document.getElementById(id);
    if (el) el.removeAttribute('data-tier');
  });
})();
