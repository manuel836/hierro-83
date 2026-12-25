/* Hierro 83 — service worker.
   - /api/*: siempre a red, nunca se guarda.
   - Páginas: primero la red, para no abrir una versión vieja tras
     publicar; sin red o si tarda más de 4 s, la copia guardada. Las
     del entreno se guardan al abrir la app, aunque no se visiten.
   - /_next/static/*: primero la copia; su nombre cambia con el contenido.
   - /pose/*: igual; es lo que reconoce el cuerpo en el análisis por video.
   - Avisos: el fin del descanso, con el teléfono bloqueado.
   El precache va entrada por entrada: addAll falla entero por un 404. */

const CACHE = 'hierro83-shell-v2';
const PAGE_TIMEOUT_MS = 4000;
const SHELL = ['/manifest.webmanifest', '/icons/icon.svg'];
/** Lo que hace falta para entrenar sin señal. */
const GYM = ['/hoy', '/entreno', '/entreno/sesion'];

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

/** Guarda esas pantallas con todo lo que cargan, aunque nunca se hayan abierto. */
async function keepScreens() {
  const cache = await caches.open(CACHE);
  for (const url of GYM) {
    const response = await fetch(url);
    if (!response.ok || response.redirected) continue;
    const html = await response.clone().text();
    // Primero sus partes: una pantalla guardada sin ellas no abre.
    for (const part of new Set(html.match(/\/_next\/static\/[^"'\\ )<>]+/g))) {
      if (!(await cache.match(part))) await cache.add(part);
    }
    await cache.put(url, response);
  }
}

self.addEventListener('message', (event) => {
  // Con la señal a medias se queda como estaba; se intenta en la próxima apertura.
  if (event.data === 'guarda-pantallas') event.waitUntil(keepScreens().catch(() => {}));
});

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

self.addEventListener('push', (event) => {
  let notice;
  try {
    notice = event.data.json().notification;
  } catch {
    notice = null;
  }
  // Algo se muestra siempre: si no, iOS retira el permiso.
  const {
    title = 'Descanso terminado',
    body = 'Vuelve a tu entreno.',
    navigate = '/entreno',
    tag = 'descanso',
  } = notice ?? {};
  event.waitUntil(
    self.registration.showNotification(title, {
      body,
      tag,
      lang: 'es-MX',
      icon: '/icons/icon-192.png',
      data: { navigate },
    }),
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const url = new URL(event.notification.data?.navigate ?? '/entreno', self.location.origin);
  const target = url.origin === self.location.origin ? url.href : self.location.origin + '/entreno';
  event.waitUntil(
    (async () => {
      const [app] = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      if (!app) return self.clients.openWindow(target);
      await app.focus();
      // Una ventana que este worker no controla no se deja llevar: queda enfocada.
      if (app.url !== target) await app.navigate(target).catch(() => {});
    })(),
  );
});
