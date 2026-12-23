// Hält die App-Dateien offline bereit. __VERSION__ und __FILES__ setzt build.mjs ein.
const CACHE = 'trainingslog-f1b9ee70c3de';
const FILES = ["./","app.js","chunk-WOT6VMZA.js","chunk-XJRO7ST4.js","hantel-180.png","hantel-192.png","hantel-512.png","index.esm-IEPGSDXR.js","index.esm-XII45IMX.js","index.esm-XV4MGFLA.js","index.html","manifest.webmanifest","style.css"];
self.addEventListener('install', (e) => e.waitUntil(
  caches.open(CACHE).then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting())));
self.addEventListener('activate', (e) => e.waitUntil(
  caches.keys().then((keys) => Promise.all(keys.filter((k) => k.startsWith('trainingslog-') && k !== CACHE).map((k) => caches.delete(k))))
    .then(() => self.clients.claim())));
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(caches.open(CACHE).then((c) => c.match(e.request, { ignoreSearch: true })).then((r) => r ?? fetch(e.request)));
});
