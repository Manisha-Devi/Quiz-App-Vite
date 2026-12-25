const CACHE_NAME = "quiz-app-v3";
const SHELL = "/";
const isAsset = url => url.origin === self.location.origin && url.pathname.startsWith("/assets/");
const isValid = (response, url, destination = "") => {
  if (!response || !response.ok) return false;
  const type = response.headers.get("content-type") || "";
  if (destination === "style" || url.pathname.endsWith(".css")) return type.includes("text/css");
  if (destination === "script" || /\.(?:m?js)$/.test(url.pathname)) return /javascript|ecmascript/.test(type);
  return !type.includes("text/html");
};
async function fetchShell(cache, request) {
  const response = await fetch(request, { cache: "no-cache" });
  if (response.ok && (response.headers.get("content-type") || "").includes("text/html")) {
    await cache.put(SHELL, response.clone());
  }
  return response;
}
self.addEventListener("install", event => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE_NAME);
    const response = await fetchShell(cache, SHELL);
    if (!response.ok) throw new Error("App shell unavailable");
    const html = await response.text();
    const assets = [...new Set([...html.matchAll(/(?:src|href)=["']([^"']+)["']/g)]
      .map(match => new URL(match[1], self.location.origin))
      .filter(isAsset).map(url => url.href))];
    // Only activate a new worker once its matching production assets are available.
    await Promise.all(assets.map(async href => {
      const url = new URL(href);
      const asset = await fetch(href, { cache: "no-cache" });
      if (!isValid(asset, url)) throw new Error("App asset unavailable: " + url.pathname);
      await cache.put(href, asset);
    }));
    await self.skipWaiting();
  })());
});
self.addEventListener("activate", event => {
  event.waitUntil((async () => {
    for (const name of await caches.keys()) {
      if (name.startsWith("quiz-app-") && name !== CACHE_NAME) await caches.delete(name);
    }
    await self.clients.claim();
  })());
});
self.addEventListener("fetch", event => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== self.location.origin ||
      url.pathname.startsWith("/api/") || url.pathname.startsWith("/json/")) return;
  if (request.mode === "navigate") {
    event.respondWith((async () => {
      const cache = await caches.open(CACHE_NAME);
      try {
        return await fetchShell(cache, request);
      } catch (error) {
        const saved = await cache.match(SHELL);
        if (saved) return saved;
        throw error;
      }
    })());
    return;
  }
  if (!isAsset(url)) return;
  event.respondWith((async () => {
    const cache = await caches.open(CACHE_NAME);
    const saved = await cache.match(request);
    // Vite's content-hashed assets can be reused safely by exact URL.
    if (isValid(saved, url, request.destination)) return saved;
    const response = await fetch(request, { cache: "no-cache" });
    if (isValid(response, url, request.destination)) {
      await cache.put(request, response.clone());
      return response;
    }
    // Never serve an HTML SPA fallback as JavaScript or CSS.
    return new Response("App asset unavailable", { status: 503, headers: { "Cache-Control": "no-store", "Content-Type": "text/plain" } });
  })());
});
