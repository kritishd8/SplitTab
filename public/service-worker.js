/* SplitTab Service Worker */
const CACHE_NAME = "splittab-v5";
const APP_ROOT = new URL("./", self.registration.scope);
const ASSETS = [APP_ROOT.toString()];

// Install: cache all assets
self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(ASSETS)),
  );
  self.skipWaiting();
});

// Activate: clean old caches
self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)),
        ),
      ),
  );
  self.clients.claim();
});

// Fetch: use the network first so new React bundles are not masked by stale PWA assets.
self.addEventListener("fetch", (event) => {
  const url = new URL(event.request.url);

  // Google Fonts — network first, fall back gracefully
  if (
    url.hostname.includes("fonts.googleapis.com") ||
    url.hostname.includes("fonts.gstatic.com")
  ) {
    event.respondWith(
      fetch(event.request).catch(() => caches.match(event.request)),
    );
    return;
  }

  // App assets — network first, cache as an offline fallback.
  event.respondWith(
    (async () => {
      try {
        const response = await fetch(event.request);
        if (response.ok && event.request.method === "GET") {
          const clone = response.clone();
          caches
            .open(CACHE_NAME)
            .then((cache) => cache.put(event.request, clone));
        }
        return response;
      } catch {
        const cached = await caches.match(event.request);
        if (cached) return cached;
        if (event.request.mode === "navigate")
          return caches.match(APP_ROOT.toString());
        return Response.error();
      }
    })(),
  );
});
