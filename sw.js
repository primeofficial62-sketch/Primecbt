// ---- Version: bump this on every deploy so old caches get cleared ----
// v4 clears previously cached HTML that can briefly expose the legacy palette.
const VERSION = 'v127-navigation-waituntil-recovery-20261223';
const STATIC_CACHE = `static-${VERSION}`;
const PAGES_CACHE = `pages-${VERSION}`;
const IMAGE_CACHE = `images-${VERSION}`;

const MAX_IMAGES = 80;
const MAX_PAGES = 20;
const NAV_TIMEOUT_MS = 15000;

self.addEventListener('install', (e) => {
  e.waitUntil(
    caches.open(PAGES_CACHE)
      .then(async (c) => {
        await c.add('/').catch(() => {});
        await c.add('/home.html').catch(() => {});
      })
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    const keep = [STATIC_CACHE, PAGES_CACHE, IMAGE_CACHE];
    const keys = await caches.keys();
    await Promise.all(keys.filter((k) => !keep.includes(k)).map((k) => caches.delete(k)));
    if (self.registration.navigationPreload) {
      try { await self.registration.navigationPreload.enable(); } catch (_) {}
    }
    await self.clients.claim();
  })());
});

async function trimCache(name, max) {
  const cache = await caches.open(name);
  const keys = await cache.keys();
  if (keys.length > max) {
    await Promise.all(keys.slice(0, keys.length - max).map((k) => cache.delete(k)));
  }
}

// Static assets and images use cache-first delivery. Their URLs are versioned
// when the app changes, so repeat visits do not waste mobile data re-downloading
// files that are already available locally.
async function cacheFirst(req, cacheName, maxItems) {
  const cache = await caches.open(cacheName);
  const cached = await cache.match(req);
  if (cached) return cached;

  const response = await fetch(req);
  if (response && (response.ok || response.type === 'opaque')) {
    try {
      await cache.put(req, response.clone());
      if (maxItems) await trimCache(cacheName, maxItems);
    } catch (_) {
      // Storage pressure must never block a successful network response.
    }
  }
  return response;
}

// Return a previously visited page immediately, then refresh it in the
// background. On a first visit, use navigation preload when available.
async function refreshNavigation(req, cache) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), NAV_TIMEOUT_MS);
  try {
    const res = await fetch(req, { cache: 'no-store', signal: controller.signal });
    if (res && res.ok) {
      try {
        await cache.put(req, res.clone());
        await trimCache(PAGES_CACHE, MAX_PAGES);
      } catch (_) {
        // A cache write failure must not block navigation.
      }
    }
    return res || null;
  } catch (_) {
    return null;
  } finally {
    clearTimeout(timeout);
  }
}

// Register background work while the fetch event is still active. Calling
// waitUntil only after awaiting CacheStorage can throw InvalidStateError and
// turn an otherwise valid cached navigation into a browser network failure.
async function fastNavigation(req, cachePromise, refreshPromise) {
  const cache = await cachePromise;
  const cached = await cache.match(req);
  if (cached) return cached;

  let res = null;
  try {
    res = await refreshPromise;
  } catch (_) {
    res = null;
  }

  if (res) return res;

  const fallback = await cache.match('/home.html') || await cache.match('/');
  if (fallback) return fallback;

  return new Response(
    '<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>PRIME CBT — Connection problem</title><body style="margin:0;min-height:100vh;display:grid;place-items:center;background:#070D1C;color:#FFFFFF;font:16px system-ui,sans-serif"><main style="max-width:420px;padding:28px;text-align:center"><h1>Connection problem</h1><p style="color:#aaa;line-height:1.6">PRIME CBT could not load this page. Your account and progress are safe. Check your connection and try again.</p><button onclick="location.reload()" style="border:0;border-radius:10px;padding:12px 20px;background:#31D3A2;color:#070D1C;font-weight:700">Try again</button></main></body></html>',
    { status: 503, headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'retry-after': '5' } }
  );
}

// Pre-cache only the public app-section HTML shells. Never cache API,
 // authentication, or Supabase responses through this message channel.
self.addEventListener('message', (event) => {
  const data = event.data;
  if (!data || data.type !== 'PRIME_PREWARM' || !Array.isArray(data.urls)) return;
  event.waitUntil((async () => {
    const cache = await caches.open(PAGES_CACHE);
    const allowed = new Set(['/home.html', '/practice.html', '/materials.html', '/community.html', '/profile.html']);
    // Serial, low-priority prewarming is deliberately connection-agnostic:
    // even weak networks gradually build a local shell cache without a burst
    // of parallel requests competing with the student's current activity.
    for (const raw of data.urls.slice(0, 4)) {
      try {
        const url = new URL(raw, self.location.origin);
        if (url.origin !== self.location.origin || !allowed.has(url.pathname)) continue;
        const request = new Request(url.href, { method: 'GET', credentials: 'same-origin' });
        if (await cache.match(request)) continue;
        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), 10000);
        let response;
        try {
          response = await fetch(request, { signal: controller.signal, priority: 'low' });
        } finally {
          clearTimeout(timeout);
        }
        if (response && response.ok && response.headers.get('content-type')?.includes('text/html')) {
          await cache.put(request, response.clone());
        }
      } catch (_) {
        // A slow/offline request is skipped; the next visit can retry it.
      }
    }
    await trimCache(PAGES_CACHE, MAX_PAGES);
  })());
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);
  if (!/^https?:$/.test(url.protocol)) return;

  // Admin pages are authenticated workspaces. Keep them network-only: never
  // cache the admin shell or its assets in the shared student PWA cache.
  if (url.origin === self.location.origin && url.pathname.startsWith('/admin/')) return;

  const isSupabase = url.hostname.endsWith('supabase.co');

  // Supabase: only cache public images; never cache API/auth/realtime/data
  if (isSupabase) {
    const isPublicImage =
      url.pathname.includes('/storage/v1/object/public/') ||
      url.pathname.includes('/storage/v1/render/image/');
    if (isPublicImage) e.respondWith(cacheFirst(req, IMAGE_CACHE, MAX_IMAGES));
    return;
  }

  // Never touch API routes
  if (url.origin === self.location.origin && url.pathname.startsWith('/api/')) return;

  // Pages
  if (req.mode === 'navigate') {
    const cachePromise = caches.open(PAGES_CACHE);
    const refreshPromise = cachePromise.then((cache) => refreshNavigation(req, cache));
    // This is deliberately called synchronously, before any awaited work.
    e.waitUntil(refreshPromise);
    e.respondWith(fastNavigation(req, cachePromise, refreshPromise));
    return;
  }

  // Images (any origin)
  if (req.destination === 'image') {
    e.respondWith(cacheFirst(req, IMAGE_CACHE, MAX_IMAGES));
    return;
  }

  // Scripts, styles, fonts (same origin or common font/CDN hosts)
  if (['script', 'style', 'font', 'worker'].includes(req.destination)) {
    e.respondWith(cacheFirst(req, STATIC_CACHE));
    return;
  }
});

// ---- Your original push / notification code (unchanged) ----
self.addEventListener('push', (e) => {
  const d = e.data ? e.data.json() : {};
  e.waitUntil(self.registration.showNotification(d.title || 'Notification', {
    body: d.body || '',
    tag: d.tag,
    data: { url: d.url || '/' },
  }));
});

self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  e.waitUntil(clients.openWindow(e.notification.data.url || '/'));
});