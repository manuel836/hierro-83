/* Hierro 83 — service worker.
   - /api/*: siempre a red, nunca se guarda.
   - Páginas: primero la red, para no abrir una versión vieja tras
     publicar; sin red o si tarda más de 4 s, la copia guardada.
   - /_next/static/*: primero la copia; su nombre cambia con el contenido.
   - /pose/*: igual; es lo que reconoce el cuerpo en el análisis por video.
   El precache va entrada por entrada: addAll falla entero por un 404. */

const CACHE = 'hierro83-shell-v2';
const PAGE_TIMEOUT_MS = 4000;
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

async function store(request, response) {
  if (response.ok && !response.redirected) {
    const copy = response.clone();
    const cache = await caches.open(CACHE);
    await cache.put(request, copy);
  }
  return response;
}

async function page(event) {
  const { request } = event;
  const cached = await caches.match(request);
  const network = fetch(request).then((response) => store(request, response));
  // La red puede fallar después de haber respondido con la copia.
  event.waitUntil(network.catch(() => {}));
  if (!cached) {
    return network.catch(async (error) => {
      // `/` solo redirige y no se puede guardar.
      if (new URL(request.url).pathname === '/' && (await caches.match('/hoy'))) {
        return Response.redirect('/hoy');
      }
      throw error;
    });
  }
  const late = new Promise((resolve) => {
    setTimeout(() => resolve(cached), PAGE_TIMEOUT_MS);
  });
  return Promise.race([network.catch(() => cached), late]);
}

async function asset(request) {
  const cached = await caches.match(request);
  return cached ?? store(request, await fetch(request));
}

/** Archivos grandes: se guardan aparte para no esperar a tenerlos completos. */
async function heavy(event) {
  const cached = await caches.match(event.request);
  if (cached) return cached;
  const response = await fetch(event.request);
  // Sin espacio en el teléfono se usan igual; la próxima vez se bajan otra vez.
  event.waitUntil(store(event.request, response.clone()).catch(() => {}));
  return response;
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin) return;
  if (url.pathname.startsWith('/api/')) return;
  if (request.mode === 'navigate') {
    event.respondWith(page(event));
  } else if (url.pathname.startsWith('/pose/')) {
    event.respondWith(heavy(event));
  } else if (url.pathname.startsWith('/_next/static/') || SHELL.includes(url.pathname)) {
    event.respondWith(asset(request));
  }
});
