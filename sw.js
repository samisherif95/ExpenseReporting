// Keeps the app on the phone so it opens with no signal.
// VERSION and FILES are written by `npm run stamp`; run it after any change.
const VERSION = 'a0d34ae3c6b7';
const FILES = [
  './',
  'styles.css',
  'manifest.webmanifest',
  'js/app.js',
  'js/cards.js',
  'js/currencies.js',
  'js/dates.js',
  'js/db.js',
  'js/fx.js',
  'js/parse.js',
  'js/report.js',
  'js/speech.js',
  'vendor/jspdf.plugin.autotable.min.js',
  'vendor/jspdf.umd.min.js',
  'icons/icon-180.png',
  'icons/icon-192.png',
  'icons/icon-512.png',
];

self.addEventListener('install', (e) => e.waitUntil((async () => {
  const cache = await caches.open(`app-${VERSION}`);
  await cache.addAll(FILES.map((f) => new Request(f, { cache: 'reload' })));
  await self.skipWaiting();
})()));

self.addEventListener('activate', (e) => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k.startsWith('app-') && k !== `app-${VERSION}`) await caches.delete(k);
  await self.clients.claim();
})()));

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  e.respondWith((async () => {
    const cache = await caches.open(`app-${VERSION}`);
    const hit = await cache.match(e.request.mode === 'navigate' ? './' : e.request, { ignoreSearch: true });
    return hit || fetch(e.request);
  })());
});
