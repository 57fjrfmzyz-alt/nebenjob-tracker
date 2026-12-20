// Offline-Modus: alle Dateien liegen im Cache. Antwort kommt sofort aus dem Cache,
// im Hintergrund wird die neueste Version geholt und beim nächsten Öffnen verwendet.
const CACHE = 'nebenjob-v2'; // bei jeder Veröffentlichung erhöhen, damit alle Dateien frisch geladen werden
const FILES = [
  './',
  'index.html',
  'style.css',
  'calc.js',
  'app.js',
  'manifest.webmanifest',
  'icons/icon.svg',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'icons/icon-maskable-512.png',
  'icons/apple-touch-icon.png',
  'icons/favicon-32.png',
];

self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(FILES)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', event => {
  const { request } = event;
  if (request.method !== 'GET' || new URL(request.url).origin !== location.origin) return;
  event.respondWith(caches.open(CACHE).then(async cache => {
    const cached = await cache.match(request, { ignoreSearch: true });
    const fresh = fetch(request)
      .then(response => {
        if (response.ok) cache.put(request, response.clone());
        return response;
      })
      .catch(() => cached);
    if (cached) {
      event.waitUntil(fresh); // im Hintergrund aktualisieren
      return cached;
    }
    return fresh;
  }));
});
