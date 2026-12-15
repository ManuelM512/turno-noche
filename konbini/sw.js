// Turno Noche — offline support. Network first (so a new version is never hidden by an old cache),
// falling back to the last copy seen when there is no connection. Same-origin GET requests only.
const CACHE = 'turno-noche-v11';
// The recorded voice (audio/voz/<id>.mp3?v=<pack version>) lives in its own cache: a file never changes
// under its address, so it is served from here first and it survives the game's own updates.
const VOICE = 'turno-noche-voz';

// Art is fetched lazily by the game (a scene only when that customer walks in), so it is warmed here:
// one request each, failures ignored (an illustration that does not exist yet is simply skipped).
const ART = ['fachada-noche', 'fachada-madrugada', 'fachada-amanecer', 'mostrador', 'amanecer-ventana', 'sala-descanso',
  'tanaka', 'yuki', 'sato', 'mori', 'ken', 'lucia', 'tao', 'mio',
  'avatar-tanaka', 'avatar-yuki', 'avatar-sato', 'avatar-mori', 'avatar-ken', 'avatar-lucia', 'avatar-tao', 'avatar-mio'].map((n) => `./img/${n}.webp`);

// Code added after a player's first visit (that visit's warm-up message could not include it):
// precached here so an installed game that updates offline-first still has every module.
const CODE = ['./js/core/anki-apkg.js', './js/core/anki.js', './js/ui/anki.js', './css/anki.css',
  './js/core/reading.js', './js/ex/reading.js', './js/ui/lectura.js', './js/core/voice.js', './data/voice.json'];

self.addEventListener('install', (event) => {
  self.skipWaiting();
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    // stroke data for the "Cartel a mano" sheet: fetched lazily by the game, warmed here so it works offline
    try { const res = await fetch('./data/strokes.json'); if (res.ok) await cache.put('./data/strokes.json', res); } catch { /* skip */ }
    await Promise.all([...CODE, ...ART].map(async (url) => {
      try { const res = await fetch(url); if (res.ok) await cache.put(url, res); } catch { /* offline or missing: skip */ }
    }));
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) if (key !== CACHE && key !== VOICE) await caches.delete(key);
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (url.search.includes('selftest')) return;
  if (url.pathname.includes('/audio/voz/')) {
    event.respondWith((async () => {
      const cache = await caches.open(VOICE);
      const hit = await cache.match(req.url);
      if (hit) return hit;
      const res = await fetch(req.url, { credentials: 'same-origin' });
      if (res && res.status === 200 && res.type === 'basic') cache.put(req.url, res.clone()).catch(() => {});
      return res;
    })());
    return;
  }
  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    try {
      // revalidate with the server every time (a cheap 304 when nothing changed): a plain static
      // server sends no Cache-Control, and the browser would otherwise keep serving an old file
      const res = await fetch(req.url, { cache: 'no-cache', credentials: 'same-origin' });
      if (res && res.ok && res.type === 'basic') cache.put(req, res.clone()).catch(() => {});
      return res;
    } catch (err) {
      const hit = await cache.match(req, { ignoreSearch: req.mode === 'navigate' });
      if (hit) return hit;
      if (req.mode === 'navigate') { const shell = await cache.match('./index.html') || await cache.match('./'); if (shell) return shell; }
      throw err;
    }
  })());
});

// The first visit is not controlled by the worker yet, so nothing it fetched went through the cache:
// the page sends the list of what it loaded and the worker stores it (so day one already works offline).
self.addEventListener('message', (event) => {
  const data = event.data || {};
  // the page says which version of the recordings it uses: older ones are dropped
  if (data.type === 'voz-keep' && Number.isFinite(data.v)) {
    event.waitUntil((async () => {
      const cache = await caches.open(VOICE);
      const old = (await cache.keys()).filter((req) => new URL(req.url).searchParams.get('v') !== String(data.v));
      await Promise.all(old.map((req) => cache.delete(req)));
    })());
    return;
  }
  if (data.type !== 'warm' || !Array.isArray(data.urls)) return;
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    for (const raw of data.urls.slice(0, 400)) {
      try {
        const url = new URL(raw, self.location.href);
        if (url.origin !== self.location.origin || url.search.includes('selftest') || url.pathname.includes('/audio/voz/')) continue;
        if (await cache.match(url.href)) continue;
        const res = await fetch(url.href);
        if (res.ok && res.type === 'basic') await cache.put(url.href, res);
      } catch { /* skip */ }
    }
  })());
});
