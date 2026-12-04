// Only immutable, public build assets and app icons are available from the offline cache.
const STATIC_CACHE = "spendlens-static-v2";
self.addEventListener("install", event => event.waitUntil(self.skipWaiting()));
self.addEventListener("activate", event => {
  event.waitUntil((async () => {
    const old = ["spendlens-shell-v1", "spendlens-data-v1"];
    await Promise.all(old.map(name => caches.delete(name)));
    await self.clients.claim();
  })());
});
self.addEventListener("fetch", event => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== self.location.origin) return;
  if (!/^\/(assets\/[^/]+\.(js|css|woff2)|icon-(192|512)\.png)$/.test(url.pathname) || url.search) return;
  event.respondWith((async () => {
    const cache = await caches.open(STATIC_CACHE);
    const hit = await cache.match(request);
    if (hit) return hit;
    const result = await fetch(request);
    if (result.ok && !result.redirected && !result.headers.get("content-type")?.includes("text/html")) {
      await cache.put(request, result.clone());
    }
    return result;
  })());
});
