// Always ask the network first (skipping the browser cache), so a new version shows up
// the next time the game opens. The saved copy is only used when there's no connection.
const C = 'ww-v2';
self.addEventListener('install', e => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(
  caches.keys().then(ks => Promise.all(ks.filter(k => k !== C).map(k => caches.delete(k)))).then(() => self.clients.claim())
));
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  // music streams with partial (range) requests; let the browser handle it directly
  if (u.pathname.includes('/mus/')) return;
  e.respondWith(
    fetch(e.request.url, { cache: 'no-store' }).then(r => {
      if (r.ok) { const copy = r.clone(); caches.open(C).then(c => c.put(e.request, copy)); }
      return r;
    }).catch(() => caches.match(e.request))
  );
});
