// Service worker: app shell works offline, data is network-first. Bump CACHE when the shell list changes.
// All URLs are relative to this file so the app works under /dash/ (any project-site subpath).
const CACHE = 'dp-v60';
const SHELL = [
  './', 'index.html', 'manifest.webmanifest', 'css/style.css',
  'js/account.js', 'js/app.js', 'js/calendar.js', 'js/charts.js', 'js/cloud-config.js', 'js/cloud.js', 'js/dump.js', 'js/export.js', 'js/overview.js', 'js/planner.js', 'js/store.js', 'js/terms.js', 'js/ui.js',
  'icons/icon-192.png', 'icons/icon-512.png', 'icons/maskable-512.png', 'icons/apple-touch-icon.png', 'icons/favicon.svg',
  'fonts/figtree-latin-wght-normal.woff2',
];
const SCOPE = new URL('./', self.location).href;
const SHELL_URLS = new Set(SHELL.map((p) => new URL(p, SCOPE).href));
const NETWORK_TIMEOUT_MS = 4000;

self.addEventListener('install', (event) => {
  // No skipWaiting here: the page asks for it (SKIP_WAITING) when the app is hidden or the user taps Reload.
  event.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL.map((p) => new Request(p, { cache: 'reload' })))));
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    for (const k of await caches.keys()) if (k !== CACHE) await caches.delete(k);
    await self.clients.claim();
  })());
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') self.skipWaiting();
});

const keyFor = (url) => new URL(url.pathname, url.origin).href; // never key on the query string

function timeout(ms) { return new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), ms)); }

async function fromCache(key, flagOffline) {
  const hit = await (await caches.open(CACHE)).match(key);
  if (!hit || !flagOffline) return hit;
  const headers = new Headers(hit.headers);
  headers.set('x-dp-offline', '1');
  return new Response(hit.body, { status: hit.status, statusText: hit.statusText, headers });
}

async function networkFirst(request, key, { limit, flagOffline }) {
  try {
    const net = fetch(request, { cache: 'no-store' });
    const res = await (limit ? Promise.race([net, timeout(limit)]) : net);
    if (res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(key, copy)); }
    return res;
  } catch (err) {
    const hit = await fromCache(key, flagOffline);
    if (hit) return hit;
    throw err;
  }
}

async function cacheFirst(request) {
  const cache = await caches.open(CACHE);
  const hit = await cache.match(request);
  if (hit) return hit;
  const res = await fetch(request); // the browser still checks SRI on the script element
  if (res.ok) cache.put(request, res.clone());
  return res;
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);

  if (url.origin === 'https://cdnjs.cloudflare.com') { event.respondWith(cacheFirst(request)); return; }
  if (url.origin !== self.location.origin) return;

  // Real data: network first, last synced copy when offline. Test-mode files (?data=...) live at other paths and are never cached.
  if (url.href.startsWith(SCOPE + 'data/') && url.pathname.endsWith('.json')) {
    event.respondWith(networkFirst(request, keyFor(url), { flagOffline: true }));
    return;
  }
  // Pages: ignore the query so ?data=...&now=... still gets the shell.
  if (request.mode === 'navigate') {
    event.respondWith(networkFirst(request, new URL('index.html', SCOPE).href, { limit: NETWORK_TIMEOUT_MS }));
    return;
  }
  if (SHELL_URLS.has(keyFor(url))) {
    event.respondWith(networkFirst(request, keyFor(url), { limit: NETWORK_TIMEOUT_MS }));
  }
});

// Tapping the focus session notification brings Dash to the front (or opens it).
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  event.waitUntil((async () => {
    const wins = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const open = wins.find((w) => w.url.startsWith(SCOPE));
    if (open) return open.focus();
    return self.clients.openWindow(SCOPE);
  })());
});
