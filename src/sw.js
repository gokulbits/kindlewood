// Kindlewood service worker. Built by vite.config.ts, which fills in the version and file list.
const CACHE = "kindlewood-__VERSION__";
const FILES = __FILES__;

// take over as soon as the new files are in; waiting for every tab to close left phones on an
// old version for days
self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith("kindlewood-") && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
      .then(rescueOldPages),
  );
});

// Pages that answer show their own countdown and reload. Older ones never set up the update
// check, so they'd sit on the old version until every tab closed; reload those here.
const answered = new Set();
self.addEventListener("message", (e) => {
  if (e.data === "pong" && e.source) answered.add(e.source.id);
  // older pages ask for this from their Update button
  if (e.data === "skipWaiting") self.skipWaiting();
});

async function rescueOldPages() {
  const pages = await self.clients.matchAll({ type: "window" });
  for (const p of pages) p.postMessage("ping");
  await new Promise((r) => setTimeout(r, 2000));
  for (const p of pages) if (!answered.has(p.id)) p.navigate(p.url).catch(() => undefined);
}

// cache first: everything the game needs is in the cache. The only thing it asks a server for during
// play is the time (src/clock.ts), with a HEAD request that goes straight past this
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
