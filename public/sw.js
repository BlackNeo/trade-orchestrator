/* TradeYogi — pass-through service worker.
   Installed only in production builds. Never caches aggressively:
   network-first with a last-resort cache fallback. */

// Bump = purge du cache des anciennes versions côté client (activate efface
// toute cache dont le nom diffère). Les assets Vite sont hashés de toute façon.
const CACHE = "tradeyogi-runtime-v4";

self.addEventListener("install", (event) => {
  self.skipWaiting();
  event.waitUntil(
    // Ne pas pré-cacher la racine HTML : elle peut contenir un bundle obsolète.
    caches.open(CACHE).then((cache) => cache.add("/manifest.webmanifest")),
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
  // Navigation HTML : réseau uniquement. En cas d'absence réseau, laisser
  // le navigateur afficher son erreur plutôt que de servir une app obsolète.
  if (event.request.mode === "navigate") {
    event.respondWith(fetch(event.request));
    return;
  }
  event.respondWith(
    fetch(event.request).catch(() => caches.match(event.request)),
  );
});
