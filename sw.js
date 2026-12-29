// PRIME CBT performance worker: public static assets may be revalidated in the background;
// HTML navigations and every API/authenticated response always go to the network.
// Rotate only public scripts and styles; preserve image and offline-download caches.
const VERSION = "v132-cbt-navigation-resilience-20261228";
const STATIC_CACHE = "prime-static-v133-cbt-navigation-resilience";
const IMAGE_CACHE = `prime-images-${VERSION}`;
const OFFLINE_CACHE = `prime-offline-${VERSION}`;
// Admin HTML navigations are network-first, so repaired inline scripts are fetched fresh.\nconst OFFLINE_URL = "/offline";
const NAV_TIMEOUT_MS = 60000;
const MAX_IMAGES = 80;
const MAX_STATIC_ASSETS = 240;
const assetRequests = new Map();

self.addEventListener("install", (event) => {
  event.waitUntil((async () => {
    // Offline page is optional at install time: a missing/failed asset must not
    // prevent the new worker from installing and taking control.
    try {
      const url = new URL(OFFLINE_URL, self.location.origin);
      const response = await fetch(url.href, { cache: "no-store", redirect: "follow" });
      if (response && response.ok && !response.redirected &&
          response.type !== "opaqueredirect" && new URL(response.url).href === url.href) {
        const cache = await caches.open(OFFLINE_CACHE);
        await cache.put(url.href, response.clone());
      }
    } catch (error) {
      console.warn("PRIME CBT offline page could not be precached:", error);
    }
    await self.skipWaiting();
  })());
});

self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    const keep = [STATIC_CACHE, IMAGE_CACHE, OFFLINE_CACHE];
    const keys = await caches.keys();
    await Promise.all(keys
      .filter((key) => /^(static-|pages-|images-|prime-static-|prime-images-|prime-offline-)/.test(key) && !keep.includes(key))
      .map((key) => caches.delete(key)));
    await self.clients.claim();
  })());
});

async function trimCache(name, max) {
  const cache = await caches.open(name);
  const keys = await cache.keys();
  if (keys.length > max) {
    await Promise.all(keys.slice(0, keys.length - max).map((key) => cache.delete(key)));
  }
}

// Cache-first is reserved for non-navigation static assets. Redirects and
// opaque redirects are never written into a cache.
function mayCacheStaticResponse(request, response) {
  if (!response || response.status !== 200 || response.redirected ||
      response.type === "opaqueredirect" || response.type === "opaque") return false;
  if (request.headers.has("authorization") || request.headers.has("cookie")) return false;
  const control = (response.headers.get("cache-control") || "").toLowerCase();
  if (/(?:^|,)\s*(?:no-store|private)\b/.test(control)) return false;
  const vary = (response.headers.get("vary") || "").toLowerCase();
  if (response.headers.get("set-cookie") || vary === "*" || vary.split(",").some((item) => item.trim() === "cookie" || item.trim() === "authorization")) return false;
  return true;
}

async function fetchAndCache(request, cacheName, maxItems) {
  const key = request.url + "|" + cacheName;
  if (assetRequests.has(key)) return assetRequests.get(key).then((response) => response.clone());
  const pending = (async () => {
    const response = await fetch(request);
    if (mayCacheStaticResponse(request, response)) {
      try {
        const cache = await caches.open(cacheName);
        await cache.put(request, response.clone());
        if (maxItems) await trimCache(cacheName, maxItems);
      } catch (_) {
        // Cache/storage errors must not block a successful asset response.
      }
    } else if (response && response.status === 200) {
      // If the origin explicitly changes a formerly public asset to no-store/private,
      // do not keep serving an older cached copy.
      try { await (await caches.open(cacheName)).delete(request); } catch (_) {}
    }
    return response;
  })().finally(() => assetRequests.delete(key));
  assetRequests.set(key, pending);
  return pending;
}

// Images are immutable-looking public resources: return their cached copy immediately.
// Public scripts/styles/fonts use stale-while-revalidate so repeat navigation is fast,
// while the next request sees refreshed assets. API and HTML responses never use this.
async function cacheFirst(request, cacheName, maxItems) {
  const cache = await caches.open(cacheName);
  const cached = await cache.match(request);
  if (cached) return cached;
  return fetchAndCache(request, cacheName, maxItems);
}

async function staleWhileRevalidate(request, cacheName, maxItems) {
  const cache = await caches.open(cacheName);
  const cached = await cache.match(request);
  const refresh = fetchAndCache(request, cacheName, maxItems).catch(() => null);
  if (cached) {
    // Keep the cached response for this request; refresh is intentionally background work.
    refresh.catch(() => {});
    return cached;
  }
  const fresh = await refresh;
  if (fresh) return fresh;
  throw new Error("Static asset unavailable and no cached copy exists.");
}

async function offlineResponse() {
  try {
    const cache = await caches.open(OFFLINE_CACHE);
    const cached = await cache.match(OFFLINE_URL);
    if (cached) return cached;
  } catch (_) {}
  return new Response(
    '<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>PRIME CBT — Offline</title><body style="margin:0;min-height:100vh;display:grid;place-items:center;background:#070D1C;color:#fff;font:16px system-ui,sans-serif"><main style="max-width:420px;padding:28px;text-align:center"><h1>Connection interrupted</h1><p style="color:#b8c4d6;line-height:1.6">We could not reach PRIME CBT just now. This may be a temporary network delay. Your saved answers and progress remain safe — please try again.</p><button onclick="location.reload()" style="border:0;border-radius:10px;padding:12px 20px;background:#31D3A2;color:#070D1C;font-weight:700">Try again</button></main></body></html>',
    { status: 503, headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store", "retry-after": "5" } }
  );
}

// Always contact the origin for a navigation. Do not read from or write to a
// page cache. If fetch follows a redirect, surface the final URL as a browser
// redirect so OAuth/reset/result navigation is handled by the browser itself.
async function networkFirstNavigation(request) {
  // A slow mobile connection should not be mistaken for a total outage.
  // Give the origin 30 seconds, then retry once before showing the offline page.
  for (let attempt = 0; attempt < 2; attempt++) {
    if (attempt > 0 && self.navigator && self.navigator.onLine === false) break;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), NAV_TIMEOUT_MS);
    let retry = false;
    try {
      const response = await fetch(request, {
        cache: "no-store",
        redirect: "follow",
        signal: controller.signal
      });
      if (response && response.type === "opaqueredirect") return offlineResponse();
      if (response && response.redirected) return Response.redirect(response.url);
      if (response && [502, 503, 504].includes(response.status) && attempt === 0) {
        retry = true;
      } else if (response) {
        return response;
      }
    } catch (_) {
      // Retry one timeout/network failure while the device still reports online.
      retry = attempt === 0 && !(self.navigator && self.navigator.onLine === false);
    } finally {
      clearTimeout(timeout);
    }
    if (!retry) break;
    await new Promise(resolve => setTimeout(resolve, 700));
  }
  return offlineResponse();
}
function safeNotificationUrl(value) {
  try {
    const url = new URL(typeof value === "string" ? value : "/", self.location.origin);
    if (url.origin !== self.location.origin) return "/";
    if (url.pathname === "/index.html") url.pathname = "/";
    else if (/\.html$/i.test(url.pathname)) url.pathname = url.pathname.replace(/\.html$/i, "");
    return url.pathname + url.search + url.hash;
  } catch (_) {
    return "/";
  }
}

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (!/^https?:$/.test(url.protocol)) return;

  if (url.origin === self.location.origin && url.pathname.startsWith("/admin/")) return;
  if (url.origin === self.location.origin && url.pathname.startsWith("/api/")) return;

  if (url.hostname.endsWith("supabase.co")) {
    const publicImage = url.pathname.includes("/storage/v1/object/public/") ||
      url.pathname.includes("/storage/v1/render/image/");
    if (publicImage) event.respondWith(cacheFirst(request, IMAGE_CACHE, MAX_IMAGES));
    return;
  }

  if (request.mode === "navigate") {
    event.respondWith(networkFirstNavigation(request));
    return;
  }

  if (request.destination === "image") {
    event.respondWith(cacheFirst(request, IMAGE_CACHE, MAX_IMAGES));
    return;
  }
  if (["script", "style", "font", "worker"].includes(request.destination)) {
    event.respondWith(staleWhileRevalidate(request, STATIC_CACHE, MAX_STATIC_ASSETS));
  }
});

self.addEventListener("push", (event) => {
  let data = {};
  try { data = event.data ? event.data.json() : {}; } catch (_) {}
  event.waitUntil(self.registration.showNotification(data.title || "PRIME CBT", {
    body: data.body || "",
    tag: data.tag,
    data: { url: safeNotificationUrl(data.url) }
  }));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const target = safeNotificationUrl(event.notification.data && event.notification.data.url);
  event.waitUntil(self.clients.openWindow(target));
});
