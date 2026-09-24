// Fit Manager demo service worker — network first, cache as offline fallback.
const CACHE = 'fitmanager-demo-v1';
const ASSETS = ['./', 'index.html', 'assets/css/styles.css', 'assets/js/app.js', 'assets/js/demo/seed.js', 'assets/js/demo/store.js', 'assets/js/demo/firebase-app.js', 'assets/js/demo/firebase-firestore.js', 'fitmanager-logo.png', 'member/', 'trainer/'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(ASSETS).catch(() => {})));
  self.skipWaiting();
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k)))));
  self.clients.claim();
});

self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  const url = new URL(e.request.url);
  if (url.origin !== self.location.origin) return;
  e.respondWith(
    fetch(e.request).then(r => {
      if (r.ok) { const c = r.clone(); caches.open(CACHE).then(cache => cache.put(e.request, c)); }
      return r;
    }).catch(() => caches.match(e.request))
  );
});
