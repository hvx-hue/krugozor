// всё приложение сохраняется на устройстве при первом открытии
const CACHE = 'krugozor-ebc4a06536';
const FILES = ["./", "app.css", "app.js", "apple-touch-icon.png", "content.json", "countries.json", "d3-array.min.js", "d3-geo.min.js", "globe.js", "icon-192.png", "icon-512.png", "index.html", "manifest.webmanifest", "pwa.js", "topojson-client.min.js", "w110.json", "w50.json"];
self.addEventListener('install', e => e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(n => n.startsWith('krugozor-') && n !== CACHE).map(n => caches.delete(n)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(caches.open(CACHE).then(c => c.match(e.request, { ignoreSearch: true }).then(r => r || fetch(e.request))));
});
