/* STRATOS — pass-through service worker.
   Installed only in production builds. Never caches aggressively:
   network-first with a last-resort cache fallback. */

// Bump = purge du cache des anciennes versions côté client (activate efface
// toute cache dont le nom diffère). Les assets Vite sont hashés de toute façon.
const CACHE = "stratos-tao-v3-final";

self.addEventListener("install", (event) => {
  self.skipWaiting();
  event.waitUntil(
    caches.open(CACHE).then((cache) => cache.addAll(["/", "/manifest.webmanifest"])),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  if (event.request.method !== "GET") return;
  event.respondWith(
    fetch(event.request).catch(() => caches.match(event.request)),
  );
});
