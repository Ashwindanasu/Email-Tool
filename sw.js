/* MailDesk service worker — makes the web app installable and keeps a copy
 * of the pages/styles so the app window opens even if the server is slow.
 *
 * Strategy: always try the network first (so you always get the latest
 * version), fall back to the saved copy, and show offline.html if the
 * server isn't running. API calls (/api/...) are never cached.
 *
 * Bump VERSION when you change the list of files below.
 */
const VERSION = 'maildesk-v41-mobile';
const SHELL = [
  'index.html', 'email.html', 'history.html', 'mapping.html', 'js/config.js',
  'offline.html', 'login.html',
  'css/style.css', 'css/theme.css', 'css/mapping.css', 'css/compose.css', 'css/history.css', 'css/mobile.css', 'css/colors.css',
  'js/mapping.js', 'js/email.js', 'js/history.js', 'js/daterange.js', 'js/pwa.js',
  'icons/icon-192.png', 'icons/icon-512.png', 'icons/favicon.png',
  'manifest.webmanifest',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(VERSION)
      .then(cache => Promise.all(SHELL.map(url => cache.add(url).catch(() => null))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k !== VERSION).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  const url = new URL(req.url);

  // Only handle this app's own GET requests; never cache API calls.
  if (req.method !== 'GET' || url.origin !== self.location.origin || url.pathname.startsWith('/api/')) return;

  event.respondWith((async () => {
    try {
      const fresh = await fetch(req);
      if (fresh && fresh.ok) {
        const copy = fresh.clone();
        caches.open(VERSION).then(cache => cache.put(req, copy)).catch(() => {});
      }
      return fresh;
    } catch (err) {
      const cached = await caches.match(req, { ignoreSearch: req.mode === 'navigate' });
      if (cached) return cached;
      if (req.mode === 'navigate') {
        const offline = await caches.match('offline.html');
        if (offline) return offline;
      }
      throw err;
    }
  })());
});
