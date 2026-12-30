// Fit Manager demo service worker — network first, cache as offline fallback.
const CACHE = 'fitmanager-workspace-v2-20261230-r4';
const ASSETS = [
  './', 'index.html', 'admin/', 'legacy.html', 'assets/css/admin-workspace.css', 'assets/js/admin-workspace.js', 'assets/js/admin-ledger.js', 'assets/js/legacy-bridge.js', 'manifest.json', 'assets/css/styles.css', 'assets/css/studio.css', 'assets/css/coaching.css',
  'assets/js/coaching.js', 'assets/js/app.js', 'assets/js/smartcard.js',
  'assets/js/demo/seed.js', 'assets/js/demo/store.js', 'assets/js/demo/demo-ui.js',
  'assets/js/demo/firebase-app.js', 'assets/js/demo/firebase-firestore.js',
  'assets/img/fm-logo.svg', 'assets/img/fm-logo-light.svg', 'assets/img/fm-mark-light.svg', 'assets/img/icon-192.png', 'fitmanager-logo.svg',
  'member/', 'member/manifest.json', 'trainer/', 'trainer/manifest.json'
];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => Promise.allSettled(ASSETS.map(a => c.add(a)))));
  self.skipWaiting();
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k.startsWith('fitmanager-') && k !== CACHE).map(k => caches.delete(k)))));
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
    }).catch(() => caches.match(e.request, { ignoreSearch: true }).then(r => r || Response.error()))
  );
});
