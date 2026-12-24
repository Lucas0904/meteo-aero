// Hors ligne : réseau d'abord, copie gardée en secours. Les autres sites passent sans être touchés, sauf le relief (fixe).
const BOITE = 'appli-1', RELIEF = 'relief-1';
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(caches.keys().then((l) => Promise.all(l.filter((k) => k.startsWith('appli-') && k !== BOITE).map((k) => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET') return;
  if (u.href.startsWith('https://s3.amazonaws.com/elevation-tiles-prod/')) {
    e.respondWith(caches.open(RELIEF).then(async (b) => (await b.match(e.request)) || fetch(e.request).then((r) => { if (r.ok) b.put(e.request, r.clone()); return r; })));
    return;
  }
  if (u.origin !== location.origin) return;
  e.respondWith(caches.open(BOITE).then(async (b) => {
    try {
      const r = await fetch(e.request.url, { cache: 'no-cache', signal: AbortSignal.timeout(8000) });  // sans cela, GitHub laisse 10 min l'ancienne version
      if (r.ok) b.put(e.request, r.clone());
      return r;
    } catch (x) {
      const g = await b.match(e.request, { ignoreSearch: true });
      if (g) return g;
      throw x;
    }
  }));
});
