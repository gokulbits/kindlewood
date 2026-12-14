// Kindlewood service worker. Built by vite.config.ts, which fills in the version and file list.
const CACHE = "kindlewood-__VERSION__";
const FILES = __FILES__;

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES)));
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith("kindlewood-") && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

// the page asks for this when the player taps "Update"
self.addEventListener("message", (e) => {
  if (e.data === "skipWaiting") self.skipWaiting();
});

// cache first: everything the game needs is in the cache, and it never talks to a server during play
self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET" || new URL(req.url).origin !== location.origin) return;
  e.respondWith(
    // ignoreVary: module scripts carry an Origin header the precache requests didn't
    caches.match(req, { ignoreSearch: req.mode === "navigate", ignoreVary: true }).then((hit) => {
      if (hit) return hit;
      return fetch(req).catch(() => (req.mode === "navigate" ? caches.match("./", { ignoreVary: true }) : Response.error()));
    }),
  );
});
