// Offline support. Change VERSION with every release so phones get the new files.
const VERSION = 'carga-8';
const FILES = [
  './', 'index.html', 'manifest.webmanifest', 'css/app.css', 'data/exercises.json',
  'js/app.js', 'js/store.js', 'js/db.js', 'js/ui.js', 'js/timer.js', 'js/sets.js', 'js/swipe.js', 'js/native.js', 'js/remote.js', 'js/equipment.js', 'js/draft.js', 'js/instructions.js', 'js/progression.js', 'js/stats.js', 'js/bodymap.js', 'js/charts.js',
  'js/views/home.js', 'js/views/train.js', 'js/views/history.js', 'js/views/progress.js', 'js/views/routine.js', 'js/views/gym.js', 'js/views/setup.js', 'js/views/days.js', 'js/views/ai.js',
  'icons/icon-180.png', 'icons/icon-192.png', 'icons/icon-512.png',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: 'reload' })))));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k.startsWith('carga-') && k !== VERSION).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('message', (e) => { if (e.data === 'activate') self.skipWaiting(); });
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(caches.open(VERSION).then(async (c) => {
    const hit = await c.match(e.request, { ignoreSearch: true });
    if (hit) return hit;
    try { return await fetch(e.request); } catch (err) {
      if (e.request.mode === 'navigate') return (await c.match('index.html')) ?? Promise.reject(err);
      throw err;
    }
  }));
});
