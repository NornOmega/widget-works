// Always ask the network first (skipping the browser cache), so a new version shows up
// the next time the game opens. The saved copy is only used when there's no connection.
const C = 'ww-v2';
const SND = 'ww-snd-1';
self.addEventListener('install', e => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(
  caches.keys().then(ks => Promise.all(ks.filter(k => k !== C && k !== SND).map(k => caches.delete(k)))).then(() => self.clients.claim())
));
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  // instrument recordings never change under the same name: keep them once downloaded
  if (u.pathname.includes('/snd/')) {
    e.respondWith(caches.open(SND).then(c => c.match(e.request).then(hit => hit || fetch(e.request).then(r => { if (r.ok) c.put(e.request, r.clone()); return r; }))));
    return;
  }
  e.respondWith(
    fetch(e.request.url, { cache: 'no-store' }).then(r => {
      if (r.ok) { const copy = r.clone(); caches.open(C).then(c => c.put(e.request, copy)); }
      return r;
    }).catch(() => caches.match(e.request))
  );
});
