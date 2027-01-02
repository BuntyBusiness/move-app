const CACHE_NAME = 'move-app-shell-v17';
const SHELL_ASSETS = [
  './',
  './index.html',
  './manifest.json',
  './styles/theme.css',
  './styles/layout.css',
  './js/github-sync.js',
  './js/state.js',
  './js/garmin-parser.js',
  './js/views-strength.js',
  './js/views-today.js',
  './js/views-week.js',
  './js/views-plan.js',
  './js/race-info.js',
  './js/views-calendar.js',
  './js/plan-upload.js',
  './js/views-hikes.js',
  './js/main.js'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(SHELL_ASSETS))
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    )
  );
  self.clients.claim();
});

self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);
  // Never cache GitHub API calls—always go straight to network
  if (url.hostname === 'api.github.com') {
    return;
  }
  event.respondWith(
    caches.match(event.request).then((cached) => cached || fetch(event.request))
  );
});