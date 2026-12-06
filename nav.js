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
  if (b.dataset.nav === 'off' || document.getElementById('pnDrawer')) return;

  const SUPABASE_URL = 'https://ibuqvaqlkpcqqreybiec.supabase.co';
  const SUPABASE_KEY = 'sb_publishable_N2zdA3sFJl0z5UwPBVeoQw_ACExpSEV';
  const LOGIN_PAGE = 'auth.html';
  const SUPPORT_FALLBACK = 'home.html#support';   // used only if the page has no support handler

  const I = {
    home: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 10.8 12 3l9 7.8V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/></svg>',
    materials: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 7v14M12 7c-1.2-2-3.1-3-6-3H3v13h4c2.2 0 3.8.7 5 2M12 7c1.2-2 3.1-3 6-3h3v13h-4c-2.2 0-3.8.7-5 2"/></svg>',
    practice: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="5" y="4" width="14" height="17" rx="2"/><path d="M9 3h6v3H9zM9 14l2 2 4-4"/></svg>',
    progress: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 20V13h4v7M10 20V8h4v12M16 20V4h4v16M3 20h18"/></svg>',
    profile: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0116 0"/></svg>',
    community: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 11.5a8.5 8.5 0 0 1-8.5 8.5 8.7 8.7 0 0 1-4-.98L3 21l1.98-5.5A8.7 8.7 0 0 1 4 11.5 8.5 8.5 0 0 1 12.5 3h.0A8.5 8.5 0 0 1 21 11.5Z"/><path d="M8 12h.01M12 12h.01M16 12h.01"/></svg>',
    ai: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="4" y="8" width="16" height="12" rx="2"/><path d="M12 8V4H8M2 14h2M20 14h2M9 13v2M15 13v2"/></svg>',
    support: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 15a2 2 0 01-2 2H7l-4 4V5a2 2 0 012-2h14a2 2 0 012 2z"/></svg>',
    logout: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 21H5a2 2 0 01-2-2V5a2 2 0 012-2h4M16 17l5-5-5-5M21 12H9"/></svg>',
    burger: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M4 6h16M4 12h16M4 18h16"/></svg>'
  };

  const BOTTOM = [['home.html', 'Home', I.home], ['practice.html', 'Practice', I.practice], ['materials.html', 'Learn', I.materials], ['connect.html', 'Connect', I.community], ['profile.html', 'Profile', I.profile]];
  const SIDE = [['home.html', 'Home'], ['practice.html', 'Practice'], ['materials.html', 'Learn'], ['connect.html', 'Connect'], ['profile.html', 'Profile'], ['progress.html', 'Academic Overview'], ['my-study-plan.html', 'Study Plan'], ['ai-assistant.html', 'AI Assistant']];

  const here = (location.pathname.split('/').pop() || 'index.html').toLowerCase();
  const cur = (b.dataset.navParent || here).toLowerCase();
  const act = (h) => (h === cur ? ' is-active' : '');
  const cp = (h) => (h === cur ? ' aria-current="page"' : '');
  const wantBottom = b.dataset.bottomNav !== 'off';

  /* ---------- build markup ---------- */
  const bottom = !wantBottom ? '' : `
    <nav class="pn-bottom" aria-label="Main">
      ${BOTTOM.map(([h, t, ic]) => `<a href="${h}" class="pn-item${act(h)}"${cp(h)}>${ic}<span>${t}</span></a>`).join('')}
    </nav>`;

  const drawer = `
    <div class="pn-backdrop pn-backdrop--drawer" id="pnBackdrop" hidden></div>
    <nav class="pn-drawer" id="pnDrawer" aria-label="Sidebar">
      <div class="pn-drawer-head">
        <div class="pn-avatar" id="pnAvatar">?</div>
        <div style="min-width:0"><div class="pn-uname" id="pnName">Student</div><div class="pn-usub" id="pnSub"></div></div>
      </div>
      <ul class="pn-list">
        ${SIDE.map(([h, t]) => `<li><a href="${h}" class="pn-link${act(h)}"${cp(h)}>${t}</a></li>`).join('')}
        <li><button type="button" class="pn-link" id="pnSupportBtn">Support &amp; Review</button></li>
      </ul>
      <button type="button" class="pn-link pn-logout" id="pnLogoutBtn">Log out</button>
    </nav>`;

  const holder = document.createElement('div');
  holder.innerHTML = '<div class="pn-progress" id="pnProgress" aria-hidden="true"></div>' + bottom + drawer;
  while (holder.firstChild) b.appendChild(holder.firstChild);
  if (wantBottom) { b.classList.add('pn-has-bottom'); b.classList.add('pn-shared-nav-ready'); }

  const $ = (id) => document.getElementById(id);
  const drawerEl = $('pnDrawer'), backdrop = $('pnBackdrop');

  /* ---------- hamburger button (replaces the back button on desktop) ---------- */
  const burger = document.createElement('button');
  burger.type = 'button'; burger.className = 'pn-burger';
  burger.setAttribute('aria-label', 'Open menu');
  burger.setAttribute('aria-controls', 'pnDrawer');
  burger.setAttribute('aria-expanded', 'false');
  burger.innerHTML = I.burger;

  const back = document.querySelector('header [aria-label^="Back"], header [aria-label="Go back"], header [data-back]');
  const header = document.querySelector('header');
  if (back && back.parentNode) {
    if (!back.hasAttribute('data-keep-back')) back.classList.add('pn-back');   // data-keep-back: page controls it itself
    back.parentNode.insertBefore(burger, back);
  } else if (header) {
    // Keep the hamburger as the first direct header item. Nesting it inside
    // the brand/logo wrapper can center it or make it appear beside the logo.
    header.insertBefore(burger, header.firstChild);
  } else {
    burger.classList.add('pn-burger--float');
    b.appendChild(burger);
  }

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
    if (e.key !== 'Escape') return;
    if (drawerEl.classList.contains('is-open')) setDrawer(false);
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
  b.addEventListener('click', (e) => {
    const a = e.target.closest('a.pn-item, a.pn-link');
    if (!a || e.defaultPrevented || e.metaKey || e.ctrlKey || e.shiftKey || e.button > 0) return;
    const href = (a.getAttribute('href') || '').toLowerCase();
    if (!href || href === here) return;
    if (a.classList.contains('pn-item')) {            // highlight the tapped tab immediately
      b.querySelectorAll('.pn-bottom .pn-item').forEach((x) => x.classList.remove('is-active'));
      a.classList.add('is-active');
    }
    bar.classList.remove('run'); void bar.offsetWidth; bar.classList.add('run');   // loading line at the top
  });
  window.addEventListener('pageshow', (e) => { if (e.persisted) { paintActive(); bar.classList.remove('run'); } });

  // Download the other pages in the background so they open straight away
  const conn = navigator.connection;
  if (!(conn && conn.saveData)) {
    const picks = desktop.matches ? SIDE.map((x) => x[0]) : BOTTOM.map((x) => x[0]);
    const urls = picks.filter((h, i) => h !== here && picks.indexOf(h) === i);
    const warm = () => {
      if (window.HTMLScriptElement && HTMLScriptElement.supports && HTMLScriptElement.supports('speculationrules')) {
        const sr = document.createElement('script');
        sr.type = 'speculationrules';
        sr.textContent = JSON.stringify({ prefetch: [{ source: 'list', urls, eagerness: 'immediate' }] });
        document.head.appendChild(sr);
      } else {
        urls.forEach((u) => { const l = document.createElement('link'); l.rel = 'prefetch'; l.as = 'document'; l.href = u; document.head.appendChild(l); });
      }
    };
    const start = () => (window.requestIdleCallback ? requestIdleCallback(warm, { timeout: 3000 }) : setTimeout(warm, 1500));
    if (document.readyState === 'complete') start(); else window.addEventListener('load', start, { once: true });
  }

  /* ---------- support + logout ---------- */
  function support() {
    setDrawer(false);
    const ev = new CustomEvent('prime:support', { cancelable: true });
    if (!document.dispatchEvent(ev)) return;                       // page handled it
    if (typeof window.openSupport === 'function') return window.openSupport();
    location.href = SUPPORT_FALLBACK;
  }
  async function logout() {
    try { localStorage.removeItem('pcbt_snap'); } catch (_) {}   // same as home's log out
    try {
      if (window.supabase) {
        const db = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY);
        await db.auth.signOut();
      }
    } catch (err) { console.error('[nav] sign out failed:', err); }
    location.replace(`${LOGIN_PAGE}?mode=login`);
  }
  [['pnSupportBtn', support], ['pnLogoutBtn', logout]]
    .forEach(([id, fn]) => { const n = $(id); if (n) n.addEventListener('click', fn); });

  /* ---------- who is signed in (read from the saved session, no extra network call) ---------- */
  try {
    const raw = localStorage.getItem('sb-' + SUPABASE_URL.split('//')[1].split('.')[0] + '-auth-token');
    const s = raw && JSON.parse(raw);
    const u = s && (s.user || (s.currentSession && s.currentSession.user));
    if (u) {
      const m = u.user_metadata || {};
      const name = m.full_name || m.name || (u.email ? u.email.split('@')[0] : 'Student');
      const parts = name.trim().split(/\s+/).filter(Boolean);
      $('pnName').textContent = name;
      $('pnSub').textContent = u.email || '';
      $('pnAvatar').textContent = ((parts[0] || '?')[0] + (parts.length > 1 ? parts[parts.length - 1][0] : '')).toUpperCase();
    }
  } catch (_) { /* leave defaults */ }
})();
