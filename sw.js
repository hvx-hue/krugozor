// всё приложение сохраняется на устройстве при первом открытии
const CACHE = 'krugozor-56794bc9b8';
const FILES = ["./", "app.css", "app.js", "apple-touch-icon.png", "content.json", "countries.json", "g110.bin", "g50.bin", "globe.js", "icon-192.png", "icon-512.png", "index.html", "literata-cyrillic-400.woff2", "literata-cyrillic-700.woff2", "literata-latin-400.woff2", "literata-latin-700.woff2", "manifest.webmanifest", "pwa.js"];
self.addEventListener('install', e => e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(n => n.startsWith('krugozor-') && n !== CACHE).map(n => caches.delete(n)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(caches.open(CACHE).then(c => c.match(e.request, { ignoreSearch: true }).then(r => r || fetch(e.request))));
});
