// Generated into public/sw.js by prepare-service-worker.cjs before every build.
const CACHE_NAME = 'mi-argentina-v__BUILD_VERSION__';
const OFFLINE_PAGE = '/offline.html';

self.addEventListener('install', (event) => {
  // Do not skipWaiting: an open editor, DNI or payment flow keeps its current worker.
  event.waitUntil(caches.open(CACHE_NAME).then((cache) => cache.add(OFFLINE_PAGE)));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(caches.keys().then((names) => Promise.all(
    names.filter((name) => name.startsWith('mi-argentina-v') && name !== CACHE_NAME)
      .map((name) => caches.delete(name))
  )));
  // Do not claim existing clients. The next navigation uses the updated worker.
});

async function cacheIfPublic(request, response) {
  if (response.ok && response.type === 'basic') {
    try {
      const cache = await caches.open(CACHE_NAME);
      await cache.put(request, response.clone());
    } catch { /* Storage may be full; a successful network response still wins. */ }
  }
  return response;
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  // Account, DNI and payment responses must never be stored in Cache Storage.
  if (url.pathname === '/api' || url.pathname.startsWith('/api/')) {
    event.respondWith(fetch(request, { cache: 'no-store' }));
    return;
  }

  if (request.mode === 'navigate') {
    // A newly opened app fetches the latest Next.js HTML (and its new hashed assets).
    // Offline fallback is a neutral page, never an old authenticated app shell.
    event.respondWith(fetch(request, { cache: 'no-store' })
      .catch(async () => (await caches.match(OFFLINE_PAGE)) || Response.error()));
    return;
  }

  if (url.pathname.startsWith('/_next/static/')) {
    // Next.js fingerprints these URLs. Old and new builds cannot collide.
    event.respondWith(caches.match(request).then((cached) => cached ||
      fetch(request).then((response) => cacheIfPublic(request, response))));
    return;
  }

  if (/\.(png|jpe?g|webp|svg|ico|otf|woff2|css|js)$/.test(url.pathname)) {
    // Public assets with stable names may change between releases: network first.
    event.respondWith(fetch(request).then((response) => cacheIfPublic(request, response))
      .catch(async () => (await caches.match(request)) || Response.error()));
  }
});
