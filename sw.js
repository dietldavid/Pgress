// Offline cache. Bump VERSION with every deploy so phones pick up the new files.
const VERSION = 'pgress-v7';
const FILES = [
  './', 'index.html', 'manifest.webmanifest', 'css/app.css',
  'js/app.js', 'js/store.js', 'js/data.js', 'js/stats.js', 'js/util.js', 'js/ui.js', 'js/chart.js',
  'js/exercises.js', 'js/importers.js', 'js/format.js', 'js/picker.js', 'js/notes.js', 'js/reorder.js', 'js/timer.js', 'js/sounds.js', 'js/nav.js',
  'js/views/train.js', 'js/views/workout.js', 'js/views/history.js', 'js/views/exercises.js',
  'js/views/body.js', 'js/views/settings.js',
  'icons/apple-touch-icon.png', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/icon-maskable-512.png',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(FILES)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;
  if (req.mode === 'navigate') {
    e.respondWith(caches.match('index.html').then((r) => r || fetch(req)));
    return;
  }
  e.respondWith(caches.match(req, { ignoreSearch: true }).then((r) => r || fetch(req)));
});
