/* Hierro 83 — service worker T0.
   Cachea el shell (manifest, iconos); /api/* siempre va a red
   (network-only); el resto es stale-while-revalidate.
   Fix round 1/5 (I-2): '/' NO está en el precache — no hay ruta '/'
   hasta que una tarea de pantallas cree app/page.tsx, y cache.addAll
   es atómico (un 404 aborta todo el install). El install cachea por
   entrada con try/catch y log, y nunca falla por una entrada suelta.
   Deuda T0: los PNG 192/512 del manifest aún no existen; se
   generarán antes del deploy (por ahora solo hay /icons/icon.svg). */

const CACHE = 'hierro83-shell-v1';
const SHELL = ['/manifest.webmanifest', '/icons/icon.svg'];

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE);
      for (const url of SHELL) {
        try {
          await cache.add(url);
        } catch (err) {
          console.error('[sw] precache falló para', url, err);
        }
      }
      await self.skipWaiting();
    })(),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);
  // /api/* nunca se cachea: siempre a red.
  if (url.pathname.startsWith('/api/')) return;
  if (event.request.method !== 'GET') return;

  event.respondWith(
    caches.match(event.request).then((cached) => {
      const network = fetch(event.request)
        .then((res) => {
          if (res.ok) {
            const copy = res.clone();
            caches.open(CACHE).then((c) => c.put(event.request, copy));
          }
          return res;
        })
        .catch(() => cached);
      return cached || network;
    }),
  );
});
