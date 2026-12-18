// Service worker: app cache-first, data/*.json stale-while-revalidate
const APP = 'app-v3';
const DATA = 'data-v1';
const SHELL = ['./', 'index.html', 'style.css', 'app.js', 'manifest.webmanifest', 'icon.svg'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(APP).then(c => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys()
      .then(ks => Promise.all(ks.filter(k => k !== APP && k !== DATA).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== location.origin) return;
  if (url.pathname.includes('/data/') && url.pathname.endsWith('.json')) {
    e.respondWith(staleWhileRevalidate(e, req));
  } else {
    e.respondWith(cacheFirst(req));
  }
});

async function staleWhileRevalidate(e, req) {
  const cache = await caches.open(DATA);
  const cached = await cache.match(req);
  const net = fetch(req, { cache: 'no-cache' })
    .then(res => { if (res.ok) cache.put(req, res.clone()); return res; })
    .catch(() => null);
  if (cached) { e.waitUntil(net); return cached; }
  const res = await net;
  return res || new Response('{"error":"offline"}', {
    status: 503, headers: { 'Content-Type': 'application/json' }
  });
}

async function cacheFirst(req) {
  const cache = await caches.open(APP);
  const cached = await cache.match(req, { ignoreSearch: true });
  if (cached) return cached;
  try {
    const res = await fetch(req);
    if (res.ok) cache.put(req, res.clone());
    return res;
  } catch (_) {
    if (req.mode === 'navigate') return (await cache.match('index.html')) || (await cache.match('./'));
    return new Response('', { status: 503 });
  }
}