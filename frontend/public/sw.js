// Caches only the app shell. API, sockets and uploads always go to the network: orders are never served or queued offline.
const CACHE = "dineos-shell-v1";
self.addEventListener("install", (e) => { e.waitUntil(caches.open(CACHE).then((c) => c.add("/"))); self.skipWaiting(); });
self.addEventListener("activate", (e) => e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener("fetch", (e) => {
  const { request } = e; const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== location.origin || /^\/(api|ws)\//.test(url.pathname) || /^\/media\/(menu|banners|site)\//.test(url.pathname)) return;
  if (request.mode === "navigate") { e.respondWith(fetch(request).then((r) => { if (r.ok) { const copy = r.clone(); caches.open(CACHE).then((c) => c.put("/", copy)); } return r; }).catch(() => caches.match("/"))); return; }
  if (url.pathname.startsWith("/assets/")) e.respondWith(caches.match(request).then((hit) => hit || fetch(request).then((r) => { if (r.ok) { const copy = r.clone(); caches.open(CACHE).then((c) => c.put(request, copy)); } return r; })));
});
