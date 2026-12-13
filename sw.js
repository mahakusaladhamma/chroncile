// ChronicleDesk offline support for the installed web app. Network first: an online page always gets the newest
// version; the cache only answers when the network does not. Only this site's own GET requests are touched, so
// co-op signaling, TURN and AI providers never pass through here.
const CACHE = 'chronicledesk-v1';

// The app shell and every script and stylesheet index.html names, with their version query.
async function shell() {
  const response = await fetch('./', { cache: 'no-store' });
  if (!response.ok) throw Error('App shell unavailable.');
  const html = await response.clone().text();
  const assets = [...html.matchAll(/(?:src|href)="(\.\/(?:src|scenarios|icons)\/[^"]+|\.\/manifest\.webmanifest)"/gu)].map(match => match[1]);
  const cache = await caches.open(CACHE);
  await cache.put('./', response);
  await Promise.all([...new Set([...assets, './scenarios/oneshots.json'])].map(async url => {
    try {
      const item = await fetch(url, { cache: 'no-store' });
      if (item.ok) await cache.put(url, item);
    } catch { /* A missing extra is fetched later when online. */ }
  }));
}

self.addEventListener('install', event => {
  event.waitUntil(shell().then(() => self.skipWaiting()));
});

self.addEventListener('activate', event => {
  event.waitUntil(caches.keys()
    .then(names => Promise.all(names.filter(name => name.startsWith('chronicledesk-') && name !== CACHE).map(name => caches.delete(name))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', event => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin) return;
  const scope = new URL(self.registration.scope);
  if (!url.pathname.startsWith(scope.pathname)) return;
  // Only the app itself is stored as the shell; the website pages (downloads.html, faq.html …) keep their own entry.
  const navigation = request.mode === 'navigate' && (url.pathname === scope.pathname || url.pathname === scope.pathname + 'index.html');
  event.respondWith((async () => {
    try {
      const response = await fetch(request);
      if (response.ok && response.type === 'basic') {
        const cache = await caches.open(CACHE);
        await cache.put(navigation ? './' : request, response.clone());
      }
      return response;
    } catch (error) {
      const cached = await caches.match(navigation ? './' : request, { ignoreSearch: navigation || request.mode === 'navigate' });
      if (cached) return cached;
      throw error;
    }
  })());
});
