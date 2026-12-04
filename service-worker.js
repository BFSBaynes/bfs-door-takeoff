// Elevate Trim — offline support for dead zones.
// Pages: NETWORK-FIRST (so updates arrive right away), but if the network is slow or gone the saved copy opens instead.
// Icons / manifest: cache-first.
const CACHE_NAME = "door-takeoff-v4.0"; // Increment this every time you push a fix
const ASSETS = [
  "./",
  "./index.html",
  "./classic.html",
  "./manifest.json",
  "./icon-192.png",
  "./icon-512.png"
];
const NET_WAIT_MS = 3000; // weak signal: after 3 seconds, open the saved copy instead of waiting

// Install: save the essential files (one missing file must not block the rest)
self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) =>
      Promise.all(ASSETS.map((a) => cache.add(a).catch(() => {})))
    )
  );
  self.skipWaiting(); // Force the waiting service worker to become the active one
});

// Activate: remove older caches
self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.map((k) => (k !== CACHE_NAME ? caches.delete(k) : undefined)))
    )
  );
  self.clients.claim(); // Take control of all open tabs/windows immediately
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== location.origin) return;

  // The app's own "is there a newer version?" check goes straight to the network and is never stored
  if (url.searchParams.has("chk")) return;

  const isPage = req.mode === "navigate" || url.pathname.endsWith(".html") || url.pathname.endsWith("/");
  if (isPage) {
    event.respondWith((async () => {
      const cache = await caches.open(CACHE_NAME);
      const key = url.origin + url.pathname; // ONE saved copy per page (ignores ?v=... tails)
      const net = fetch(req).then((res) => {
        if (res && res.ok) cache.put(key, res.clone());
        return res;
      });
      event.waitUntil(net.catch(() => {})); // let the refresh finish even if we answered from the saved copy
      try {
        const timer = new Promise((resolve) => setTimeout(() => resolve(null), NET_WAIT_MS));
        const first = await Promise.race([net, timer]);
        if (first) return first;
      } catch (e) { /* offline */ }
      const saved = (await cache.match(key)) || (await caches.match(req, { ignoreSearch: true }));
      if (saved) return saved;
      return net; // nothing saved yet: wait for the network
    })());
  } else {
    // icons, manifest: saved copy first
    event.respondWith(
      caches.match(req).then((res) => res || fetch(req))
    );
  }
});
