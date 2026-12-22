// Сначала сеть (чтобы приходили обновления), без сети — сохранённая копия.
const CACHE = "kbju-v3";
const FILES = ["./", "style.css", "foods.js", "calc.js", "app.js", "manifest.webmanifest", "icon-180.png", "icon-192.png"];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES)).then(() => self.skipWaiting()));
});
self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith("kbju-") && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});
self.addEventListener("fetch", (e) => {
  if (e.request.method !== "GET" || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const hit = await cache.match(e.request, { ignoreSearch: true });
    const net = fetch(e.request).then((r) => { if (r.ok) cache.put(e.request, r.clone()); return r; });
    if (!hit) return net;
    // При слабой связи не ждём дольше 2,5 секунд
    const timeout = new Promise((ok) => setTimeout(() => ok(hit), 2500));
    return Promise.race([net.catch(() => hit), timeout]);
  })());
});
