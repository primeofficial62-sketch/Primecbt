/* PRIME-CBT shared navigation.
   Mobile (<1024px): five-tab bottom nav. Desktop (>=1024px): hamburger + slide-in drawer.
   Same links and order as home.html. Add to any page with:
     <link rel="stylesheet" href="nav.css">   (in <head>)
     <script src="nav.js" defer></script>     (before </body>)
   Optional <body> attributes:
     data-nav="off"                 no nav at all (exam, results, reader)
     data-bottom-nav="off"          no bottom nav on mobile (hamburger still works on desktop)
     data-nav-parent="progress.html" highlight this item for sub-pages (e.g. achievements)
   Optional on a back button: data-keep-back  (page decides when to show it on desktop) */
(() => {
  'use strict';
  const b = document.body;
  if (!b) return;
  if (!document.querySelector('.prime-motion-orb')) { const orb=document.createElement('div'); orb.className='prime-motion-orb'; orb.setAttribute('aria-hidden','true'); const motionHost=b.querySelector('.app')||b; motionHost.prepend(orb); b.classList.add('prime-motion-ready'); }
  if (b.dataset.nav === 'off' || b.dataset.sharedNavInitialized === 'true') return;
  // Daily Check-in is a Home-only pop-up. Home includes its own script tag.
  if (location.pathname === '/home.html' || location.pathname === '/' ) {
  if (!document.querySelector('script[src*="/daily-checkin.js"]')) {
    const checkinScript = document.createElement('script');
    checkinScript.src = '/daily-checkin.js?v=20261227-phase3-global-checkin-1';
    checkinScript.defer = true;
    document.body.appendChild(checkinScript);
  }
  }
  if (!document.querySelector('script[src*="/prime-sound.js"]')) {
    const soundScript = document.createElement('script');
    soundScript.src = '/prime-sound.js?v=phase1-sound-effects';
    soundScript.defer = true;
    document.body.appendChild(soundScript);
  }
  b.dataset.sharedNavInitialized = 'true';

  const LOGIN_PAGE = '/login.html';
  const SUPPORT_FALLBACK = 'home.html#support';   // used only if the page has no support handler

  const I = {
    home: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 10.8 12 3l9 7.8V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/></svg>',
    materials: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 7v14M12 7c-1.2-2-3.1-3-6-3H3v13h4c2.2 0 3.8.7 5 2M12 7c1.2-2 3.1-3 6-3h3v13h-4c-2.2 0-3.8.7-5 2"/></svg>',
    practice: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="5" y="4" width="14" height="17" rx="2"/><path d="M9 3h6v3H9zM9 14l2 2 4-4"/></svg>',
    progress: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 20V13h4v7M10 20V8h4v12M16 20V4h4v16M3 20h18"/></svg>',
    profile: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0116 0"/></svg>',
    ai: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="4" y="8" width="16" height="12" rx="2"/><path d="M12 8V4H8M2 14h2M20 14h2M9 13v2M15 13v2"/></svg>',
    community: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M16 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="10" cy="7" r="4"/><path d="M20 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75"/></svg>',
    support: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 15a2 2 0 01-2 2H7l-4 4V5a2 2 0 012-2h14a2 2 0 012 2z"/></svg>',
    logout: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 21H5a2 2 0 01-2-2V5a2 2 0 012-2h4M16 17l5-5-5-5M21 12H9"/></svg>',
    burger: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M4 6h16M4 12h16M4 18h16"/></svg>'
  };

  const BOTTOM = [['home.html', 'Home', I.home], ['practice.html', 'Practice', I.practice], ['materials.html', 'Materials', I.materials], ['community.html', 'Community', I.community], ['profile.html', 'Profile', I.profile]];
  // One canonical desktop drawer for every student-facing section.
  const SIDE = [['home.html', 'Home'], ['practice.html', 'Practice'], ['my-courses.html', 'My Courses'], ['materials.html', 'Materials'], ['community.html', 'Community'], ['my-study-plan.html', 'Study Plan'], ['profile.html', 'Profile']];

  const pathLeaf = (location.pathname.split('/').pop() || 'index.html').toLowerCase();
  // Cloudflare serves clean extensionless routes such as /community; normalise
  // them so shared navigation still highlights the correct .html destination.
  const here = pathLeaf.includes('.') ? pathLeaf : `${pathLeaf}.html`;
  const cur = (b.dataset.navParent || here).toLowerCase();
  const act = (h) => (h === cur ? ' is-active' : '');
  const cp = (h) => (h === cur ? ' aria-current="page"' : '');
  const wantBottom = b.dataset.bottomNav !== 'off';

  /* ---------- build markup ---------- */
  // Adopt and normalize any page-owned navigation instead of layering a second bar over it.
  const existingBars = Array.from(b.querySelectorAll('nav.pn-bottom, nav.bottom-nav, nav.mobile-bottom-nav, nav.mobile-nav'));
  const existingBottom = existingBars.shift() || null;
  existingBars.forEach((bar) => bar.remove());
  if (existingBottom) {
    existingBottom.className = 'pn-bottom';
    existingBottom.setAttribute('aria-label', 'Main navigation');
    existingBottom.removeAttribute('target');
    existingBottom.innerHTML = BOTTOM.map(([h, t, ic]) =>
      `<a href="${h}" target="_self" class="pn-item${act(h)}"${cp(h)}>${ic}<span>${t}</span></a>`
    ).join('');
  }
  const bottom = (!wantBottom || existingBottom) ? '' : `
    <nav class="pn-bottom" aria-label="Main navigation">
      ${BOTTOM.map(([h, t, ic]) => `<a href="${h}" target="_self" class="pn-item${act(h)}"${cp(h)}>${ic}<span>${t}</span></a>`).join('')}
    </nav>`;

  const hasLegacyDesktopMenu = !!(document.querySelector('.desktop-menu-toggle') && document.getElementById('siteMenu'));
  const drawer = `
    <div class="pn-backdrop pn-backdrop--drawer" id="pnBackdrop" hidden></div>
    <nav class="pn-drawer" id="pnDrawer" aria-label="Sidebar">
      <div class="pn-drawer-head">
        <div class="pn-avatar" id="pnAvatar">?</div>
        <div style="min-width:0"><div class="pn-uname" id="pnName">Student</div><div class="pn-usub" id="pnSub"></div></div>
      </div>
      <ul class="pn-list">
        ${SIDE.map(([h, t]) => `<li><a href="${h}" class="pn-link${act(h)}"${cp(h)}>${t}</a></li>`).join('')}
      </ul>
      <div class="pn-utility">
        <button type="button" class="pn-link" id="pnSupportBtn">Support &amp; Review</button>
        <button type="button" class="pn-link pn-logout" id="pnLogoutBtn">Log out</button>
      </div>
    </nav>`;

  const holder = document.createElement('div');
  holder.innerHTML = '<div class="pn-progress" id="pnProgress" aria-hidden="true"></div>' + bottom + drawer;
  while (holder.firstChild) b.appendChild(holder.firstChild);
  if (wantBottom) { b.classList.add('pn-has-bottom'); b.classList.add('pn-shared-nav-ready'); }

  const $ = (id) => document.getElementById(id);
  if (b.dataset.nav === 'bottom-only' && !window.matchMedia('(min-width:1024px)').matches) {
    const bar = $('pnProgress');
    const conn = navigator.connection || {};
    const canPrefetch = !conn.saveData && !/^(slow-2g|2g|3g)$/.test(conn.effectiveType || '');
    const prefetched = new Set();
    b.addEventListener('pointerdown', (e) => {
      const a = e.target.closest('.pn-bottom a.pn-item');
      if (!a) return;
      const href = (a.getAttribute('href') || '').toLowerCase();
      if (!href || href === here || href.startsWith('#') || href.startsWith('http') || href.startsWith('javascript:')) return;
      b.querySelectorAll('.pn-bottom a.pn-item').forEach((item) => {
        const selected = item === a;
        item.classList.toggle('is-active', selected);
        if (selected) item.setAttribute('aria-current', 'page');
        else item.removeAttribute('aria-current');
      });
      if (canPrefetch && !prefetched.has(href)) {
        prefetched.add(href);
        const link = document.createElement('link');
        link.rel = 'prefetch'; link.as = 'document'; link.href = href;
        link.setAttribute('fetchpriority', 'low'); document.head.appendChild(link);
      }
      if (bar) { bar.classList.remove('run'); void bar.offsetWidth; bar.classList.add('run'); }
    }, true);
  }
  // Retire the old Home-only sidebar trigger/menu so Home uses the same drawer as every other section.
  if (hasLegacyDesktopMenu) {
    const legacyToggle = document.querySelector('.desktop-menu-toggle');
    const legacyMenu = document.getElementById('siteMenu');
    if (legacyToggle) { legacyToggle.hidden = true; legacyToggle.style.display = 'none'; legacyToggle.setAttribute('aria-hidden', 'true'); legacyToggle.tabIndex = -1; }
    if (legacyMenu) { legacyMenu.hidden = true; legacyMenu.style.display = 'none'; legacyMenu.setAttribute('aria-hidden', 'true'); }
  }
  const drawerEl = $('pnDrawer'), backdrop = $('pnBackdrop');

  /* ---------- one fixed desktop hamburger position on every student page ---------- */
  const burger = document.createElement('button');
  burger.type = 'button'; burger.className = 'pn-burger pn-burger--float';
  burger.setAttribute('aria-label', 'Open menu');
  burger.setAttribute('aria-controls', 'pnDrawer');
  burger.setAttribute('aria-expanded', 'false');
  burger.innerHTML = I.burger;
  // Keep global navigation out of page-specific headers so back, search,
  // reader, exam and profile controls retain their own positions.
  b.appendChild(burger);

  /* ---------- open / close ---------- */
  const desktop = window.matchMedia('(min-width:1024px)');
  function setDrawer(open) {
    if (open === drawerEl.classList.contains('is-open')) return;
    drawerEl.classList.toggle('is-open', open);
    backdrop.hidden = !open;
    burger.setAttribute('aria-expanded', String(open));
    document.documentElement.classList.toggle('pn-lock', open);
    if (open) { const first = drawerEl.querySelector('a,button'); if (first) first.focus(); }
    else burger.focus();
  }
  burger.addEventListener('click', () => setDrawer(!drawerEl.classList.contains('is-open')));
  backdrop.addEventListener('click', () => setDrawer(false));
  drawerEl.addEventListener('click', (e) => { if (e.target.closest('a')) setDrawer(false); });


  document.addEventListener('keydown', (e) => {
    if (!drawerEl.classList.contains('is-open')) return;
    if (e.key === 'Escape') {
      e.preventDefault();
      setDrawer(false);
      return;
    }
    if (e.key !== 'Tab') return;

    // Keep keyboard focus inside the open navigation drawer. This prevents
    // keyboard users from tabbing into the page behind the active backdrop.
    const focusable = Array.from(drawerEl.querySelectorAll(
      'a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"])'
    )).filter((element) => !element.hidden && element.getAttribute('aria-hidden') !== 'true');
    if (!focusable.length) {
      e.preventDefault();
      burger.focus();
      return;
    }
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (e.shiftKey && (document.activeElement === first || !drawerEl.contains(document.activeElement))) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && (document.activeElement === last || !drawerEl.contains(document.activeElement))) {
      e.preventDefault();
      first.focus();
    }
  });
  const onChange = () => { if (!desktop.matches) setDrawer(false); };
  (desktop.addEventListener ? desktop.addEventListener('change', onChange) : desktop.addListener(onChange));

  /* ---------- instant feel: press feedback + prefetch ---------- */
  function paintActive() {
    b.querySelectorAll('.pn-bottom a.pn-item, .pn-drawer a.pn-link').forEach((a) => {
      a.classList.toggle('is-active', (a.getAttribute('href') || '').toLowerCase() === cur);
    });
  }
  const bar = $('pnProgress');
  function activateDestination(e) {
    const a = e.target.closest('a.pn-item, a.pn-link, a[href*="practice.html"], a[href*="practice-setup.html"]');
    if (!a || e.defaultPrevented || e.metaKey || e.ctrlKey || e.shiftKey || (e.button != null && e.button > 0)) return;
    const href = (a.getAttribute('href') || '').toLowerCase();
    if (!href || href === here || /^(#|javascript:|https?:\/\/)/i.test(href)) return;

    // Paint the destination on pointer-down, before the browser begins navigation.
    // Keep the outgoing document at full size while the browser changes pages.
    document.documentElement.classList.add('pn-navigating');
    b.querySelectorAll('.pn-bottom a.pn-item, .pn-drawer a.pn-link').forEach((item) => {
      const selected = (item.getAttribute('href') || '').toLowerCase() === href;
      item.classList.toggle('is-active', selected);
      if (selected) item.setAttribute('aria-current', 'page');
      else item.removeAttribute('aria-current');
    });
    if (drawerEl.classList.contains('is-open')) setDrawer(false);
    prefetchDestination(a);
    bar.classList.remove('run');
    void bar.offsetWidth;
    bar.classList.add('run');
  }
  // Capture pointer-down so the active state responds on the first touch,
  // not after the click event or after a slow page transition.
  b.addEventListener('pointerdown', activateDestination, true);
  // Keyboard and assistive-technology activation has no pointer-down event.
  b.addEventListener('click', (e) => {
    if (e.detail === 0) activateDestination(e);
  }, true);
  window.addEventListener('pageshow', (e) => { if (e.persisted) { paintActive(); bar.classList.remove('run'); } });

  // Prefetch only the destination a student is about to open. Avoid
  // downloading every tab on page load, which competes with dashboard data
  // and is wasteful on mobile connections.
  const conn = navigator.connection || {};
  const canPrefetch = !conn.saveData && !/^(slow-2g|2g|3g)$/.test(conn.effectiveType || '');
  const prefetched = new Set();
  function prefetchDestination(anchor) {
    if (!canPrefetch || !anchor) return;
    const href = anchor.getAttribute('href') || '';
    if (!href || href === here || /^(#|javascript:|https?:\/\/)/i.test(href) || prefetched.has(href)) return;
    prefetched.add(href);
    const link = document.createElement('link');
    link.rel = 'prefetch';
    link.as = 'document';
    link.href = href;
    link.setAttribute('fetchpriority', 'low');
    document.head.appendChild(link);
  }
  b.addEventListener('pointerover', (e) => {
    const a = e.target.closest('a.pn-item, a.pn-link');
    if (a) prefetchDestination(a);
  }, { passive: true });
  b.addEventListener('focusin', (e) => {
    const a = e.target.closest('a.pn-item, a.pn-link');
    if (a) prefetchDestination(a);
  });

    /* ---------- support + logout ---------- */
  function support() {
    setDrawer(false);
    const ev = new CustomEvent('prime:support', { cancelable: true });
    if (!document.dispatchEvent(ev)) return;                       // page handled it
    if (typeof window.openSupport === 'function') return window.openSupport();
    location.href = SUPPORT_FALLBACK;
  }
  async function logout() {
    const client = window.PrimeAuth && window.PrimeAuth.client;
    if (!client || !client.auth) {
      console.error('[nav] shared PRIME Auth client is unavailable; refusing an incomplete logout.');
      window.alert('Your session could not be verified. Please refresh and try again.');
      return;
    }
    const button = $('pnLogoutBtn');
    if (button) { button.disabled = true; button.textContent = 'Signing out…'; }
    try {
      const result = await client.auth.signOut({ scope: 'local' });
      if (result && result.error) throw result.error;
      try { localStorage.removeItem('pcbt_snap'); } catch (_) {}
      location.replace(`${LOGIN_PAGE}?mode=login`);
    } catch (err) {
      console.error('[nav] sign out failed:', err);
      if (button) { button.disabled = false; button.textContent = 'Log out'; }
      window.alert('Sign out failed. Your current session is still active. Please try again.');
    }
  }
  [['pnSupportBtn', support], ['pnLogoutBtn', logout]]
    .forEach(([id, fn]) => { const n = $(id); if (n) n.addEventListener('click', fn); });

  /* ---------- profile identity from the one shared auth client ---------- */
  (async function loadNavIdentity() {
    try {
      const client = window.PrimeAuth && window.PrimeAuth.client;
      if (!client) return;
      const initial = typeof window.PrimeAuth.waitForInitialSession === 'function'
        ? await window.PrimeAuth.waitForInitialSession()
        : null;
      const session = initial && initial.session;
      const user = session && session.user;
      if (!user) return;
      const meta = user.user_metadata || {};
      const name = meta.full_name || meta.name || (user.email ? user.email.split('@')[0] : 'Student');
      const parts = name.trim().split(/\s+/).filter(Boolean);
      $('pnName').textContent = name;
      $('pnSub').textContent = user.email || '';
      $('pnAvatar').textContent = ((parts[0] || '?')[0] + (parts.length > 1 ? parts[parts.length - 1][0] : '')).toUpperCase();
    } catch (error) { console.warn('[nav] could not load signed-in identity:', error); }
  })();
})();
