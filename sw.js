// PRIME CBT service worker: navigation is network-first and never served from page cache.
const VERSION = "v128-network-first-navigation-20261223";
const STATIC_CACHE = `prime-static-${VERSION}`;
const IMAGE_CACHE = `prime-images-${VERSION}`;
const OFFLINE_CACHE = `prime-offline-${VERSION}`;
const OFFLINE_URL = "/offline";
const NAV_TIMEOUT_MS = 15000;
const MAX_IMAGES = 80;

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
async function cacheFirst(request, cacheName, maxItems) {
  const cache = await caches.open(cacheName);
  const cached = await cache.match(request);
  if (cached) return cached;
  const response = await fetch(request);
  if (response && response.type !== "opaqueredirect" && !response.redirected &&
      (response.ok || response.type === "opaque")) {
    try {
      await cache.put(request, response.clone());
      if (maxItems) await trimCache(cacheName, maxItems);
    } catch (_) {
      // Cache/storage errors must not block a successful asset response.
    }
  }
  return response;
}

async function offlineResponse() {
  try {
    const cache = await caches.open(OFFLINE_CACHE);
    const cached = await cache.match(OFFLINE_URL);
    if (cached) return cached;
  } catch (_) {}
  return new Response(
    '<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>PRIME CBT — Offline</title><body style="margin:0;min-height:100vh;display:grid;place-items:center;background:#070D1C;color:#fff;font:16px system-ui,sans-serif"><main style="max-width:420px;padding:28px;text-align:center"><h1>You are offline</h1><p style="color:#b8c4d6;line-height:1.6">Connect to the internet and try again. Your account and progress remain safe.</p><button onclick="location.reload()" style="border:0;border-radius:10px;padding:12px 20px;background:#31D3A2;color:#070D1C;font-weight:700">Try again</button></main></body></html>',
    { status: 503, headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store", "retry-after": "5" } }
  );
}

// Always contact the origin for a navigation. Do not read from or write to a
// page cache. If fetch follows a redirect, surface the final URL as a browser
// redirect so OAuth/reset/result navigation is handled by the browser itself.
async function networkFirstNavigation(request) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), NAV_TIMEOUT_MS);
  try {
    const response = await fetch(request, {
      cache: "no-store",
      redirect: "follow",
      signal: controller.signal
    });
    if (response && response.type === "opaqueredirect") return offlineResponse();
    if (response && response.redirected) return Response.redirect(response.url);
    if (response) return response;
  } catch (_) {
    // Network unavailable or timed out: show the offline page below.
  } finally {
    clearTimeout(timeout);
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

// Optional low-priority prewarming remains available for non-navigation
// resources. These cached pages are deliberately never used to answer a visit.
self.addEventListener("message", (event) => {
  const data = event.data;
  if (!data || data.type !== "PRIME_PREWARM" || !Array.isArray(data.urls)) return;
  event.waitUntil((async () => {
    const allowed = new Set(["/home", "/practice", "/materials", "/community", "/profile"]);
    for (const raw of data.urls.slice(0, 4)) {
      try {
        const url = new URL(raw, self.location.origin);
        if (url.origin !== self.location.origin || !allowed.has(url.pathname)) continue;
        // Fetching here is only a connectivity warm-up; do not store HTML pages.
        await fetch(new Request(url.href, { method: "GET", credentials: "same-origin" }), {
          cache: "no-store"
        });
      } catch (_) {}
    }
  })());
});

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
    event.respondWith(cacheFirst(request, STATIC_CACHE));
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
