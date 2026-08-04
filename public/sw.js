/* STRATOS — pass-through service worker.
   - NE JAMAIS cacher le HTML racine (« / ») : une vieille page en cache
     empêche React de monter (bundles hashés manquants) → « plus aucun lien
     ne marche ». Le HTML est toujours réseau d'abord, sans fallback.
   - Les assets Vite sont hashés (fichier:hash.js) : on peut les mettre en
     cache de façon sûre (cache-first si présent, sinon réseau).
   - Bump du nom de cache = purge automatique des anciennes versions. */

const CACHE = "stratos-tao-v2";

self.addEventListener("install", (event) => {
  self.skipWaiting();
  // Pas d'addAll("/") : on ne met JAMAIS le HTML en cache.
  event.waitUntil(caches.open(CACHE));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;
  const url = new URL(request.url);

  // HTML / navigation : réseau d'abord, JAMAIS de fallback cache.
  // (sinon on sert une vieille page sans ses bundles → app morte.)
  if (request.mode === "navigate") {
    event.respondWith(fetch(request));
    return;
  }

  // Assets hashés (JS/CSS/images) : cache-first, sinon réseau + mise en cache.
  if (url.pathname.startsWith("/assets/")) {
    event.respondWith(
      caches.match(request).then(
        (cached) =>
          cached ||
          fetch(request).then((res) => {
            if (res.ok) {
              const clone = res.clone();
              caches.open(CACHE).then((cache) => cache.put(request, clone));
            }
            return res;
          }),
      ),
    );
    return;
  }

  // Tout le reste : réseau avec repli cache minimal (fichiers statiques).
  event.respondWith(
    fetch(request).catch(() => caches.match(request)),
  );
});
