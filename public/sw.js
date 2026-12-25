const CACHE_NAME = 'quiz-app-v2';
self.addEventListener('install', event => { event.waitUntil(self.skipWaiting()); });
self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) {
      if (key.startsWith('quiz-app-') && key !== CACHE_NAME) await caches.delete(key);
    }
    const cache = await caches.open(CACHE_NAME);
    for (const request of await cache.keys()) {
      if (new URL(request.url).pathname.startsWith("/json/")) await cache.delete(request);
    }
    await self.clients.claim();
  })());
});
self.addEventListener('fetch', event => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin || (url.pathname.startsWith('/api/') || url.pathname.startsWith('/json/'))) return;
  if (request.mode !== 'navigate' && !['script','style','font','image'].includes(request.destination)) return;
  event.respondWith((async () => {
    const cache = await caches.open(CACHE_NAME);
    try {
      const response = await fetch(request);
      const type = response.headers.get('content-type') || '';
      const valid = request.destination === 'style' ? type.includes('text/css') : request.destination === 'script' ? /javascript|ecmascript/.test(type) : true;
      if (response.ok && valid) await cache.put(request, response.clone());
      if (!response.ok || !valid) return (await cache.match(request)) || response;
      return response;
    } catch (error) {
      const saved = await cache.match(request);
      if (saved) return saved;
      throw error;
    }
  })());
});
