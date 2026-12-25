/* Hierro 83 — service worker.
   - /api/*: siempre a red, nunca se guarda.
   - Páginas: primero la red, para no abrir una versión vieja tras
     publicar; sin red o si tarda, la copia guardada. Las del entreno
     se guardan al abrir la app, aunque no se visiten, y una versión
     nueva solo reemplaza a la guardada cuando llegó con todas sus
     partes: a medias no abriría sin señal.
   - /_next/static/*: primero la copia; su nombre cambia con el contenido.
   - /pose/*: igual; es lo que reconoce el cuerpo en el análisis por video.
   - Avisos: el fin del descanso, con el teléfono bloqueado.
   El precache va entrada por entrada: addAll falla entero por un 404. */

const CACHE = 'hierro83-shell-v2';
/** Lo que se espera a la red cuando ya hay una copia. */
const PATIENCE_MS = 2500;
/** Y si hace poco no contestó: con mala señal, cada toque tardaría lo mismo. */
const SHORT_MS = 300;
const QUIET_MS = 30_000;
/** Una pantalla que no está guardada. El error del navegador no trae menú: en la app instalada no
    habría cómo regresar. Con los colores del sistema, porque aquí no llegan los de la app. */
const NO_SIGNAL = `<!doctype html><html lang="es"><head><meta charset="utf-8"><title>Sin señal</title>
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<style>:root{color-scheme:light dark;font:1rem/1.5 system-ui,sans-serif}
body{margin:0;min-height:100dvh;box-sizing:border-box;padding:1.5rem;display:grid;place-content:center;gap:1rem;text-align:center}
h1,p{margin:0}a{color:inherit;font-weight:600;text-decoration:none;padding:.875rem;border:1px solid;border-radius:.75rem}
</style></head><body><h1>Sin señal</h1><p>Esta pantalla necesita internet. Tus entrenos siguen en tu teléfono.</p>
<a href="/entreno">Ir a Entreno</a><a href="">Reintentar</a></body></html>`;
const SHELL = ['/manifest.webmanifest', '/icons/icon.svg'];
/** Lo que hace falta para entrenar y competir sin señal. */
const GYM = ['/hoy', '/entreno', '/entreno/sesion', '/entreno/tecnica', '/entreno/competencia'];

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

/** Desde cuándo la red no contesta; 0 si lo último que se pidió llegó. */
let quietSince = 0;

async function network(request) {
  const response = await fetch(request);
  quietSince = 0;
  return response;
}

/** La red si contesta a tiempo y, si no, lo de `instead`. */
async function inTime(live, instead) {
  const quiet = Date.now() - quietSince < QUIET_MS;
  let timer;
  const late = new Promise((resolve) => {
    timer = setTimeout(resolve, quiet ? SHORT_MS : PATIENCE_MS, null);
  });
  try {
    const response = await Promise.race([live, late]);
    if (response) return response;
    quietSince = Date.now();
  } catch {
    // Sin red ni siquiera se espera.
  } finally {
    clearTimeout(timer);
  }
  return instead();
}

const noSignal = () =>
  new Response(NO_SIGNAL, { status: 503, headers: { 'Content-Type': 'text/html; charset=utf-8' } });

/** Guarda una parte y dice cuáles carga ella después. */
async function keepPart(cache, part) {
  let file = await cache.match(part);
  if (!file) {
    file = await fetch(part);
    if (file.status >= 500) throw new Error(`http_${file.status}`);
    // Una que no existe tampoco le llega a nadie: no debe dejar a todos en la versión vieja.
    if (!file.ok) return [];
    await cache.put(part, file.clone());
  }
  if (!part.endsWith('.js')) return [];
  const named = (await file.text()).matchAll(/["'`](static\/[^"'`\\]+\.js)["'`]/g);
  return [...named].map(([, name]) => `/_next/${name}`);
}

/**
 * Guarda una pantalla del entreno, primero sus partes: sin ellas no abre. También las que se cargan
 * al usarla, que su código solo nombra: el video se analiza en un programa aparte.
 */
async function keep(url, response) {
  const cache = await caches.open(CACHE);
  const html = await response.clone().text();
  // Igual a la guardada: ya entró con todas sus partes, y revisarlas haría esperar.
  if ((await (await cache.match(url))?.text()) === html) return;
  const known = new Set(html.match(/\/_next\/static\/[^"'\\ )<>]+/g));
  let turn = [...known];
  while (turn.length) {
    const named = await Promise.all(turn.map((part) => keepPart(cache, part)));
    turn = [...new Set(named.flat())].filter((part) => !known.has(part));
    turn.forEach((part) => known.add(part));
  }
  await cache.put(url, response);
}

async function page(event) {
  const { request } = event;
  // `/` solo redirige y no se puede guardar.
  const home = new URL(request.url).pathname === '/' && (await caches.match('/hoy'));
  const cached = home
    ? Response.redirect(new URL('/hoy', self.location.origin))
    : await caches.match(request);
  const live = network(request).then((response) => store(request, response));
  // La red puede fallar después de haber respondido con la copia.
  event.waitUntil(live.catch(() => {}));
  return cached ? inTime(live, () => cached) : live.catch(noSignal);
}

/** Las del entreno: una versión nueva entra completa o no entra. */
async function gymPage(event, pathname) {
  const cached = await caches.match(pathname);
  const live = network(event.request);
  const whole = live.then(async (response) => {
    if (response.status >= 500) throw new Error(`http_${response.status}`);
    if (response.ok && !response.redirected) {
      await keep(pathname, response.clone()).catch((error) => {
        // Sin espacio en el teléfono no se guarda, pero con señal se ve la nueva.
        if (error.name !== 'QuotaExceededError') throw error;
      });
    }
    return response;
  });
  event.waitUntil(whole.catch(() => {}));
  return cached ? inTime(whole, () => cached) : live.catch(noSignal);
}

/** De una pantalla a otra. Si falla, Next abre la página completa, que sí está guardada. */
async function step(request, pathname) {
  const live = network(request);
  if (!(await caches.match(pathname))) return live;
  return inTime(live, () => Response.error());
}

/** Las guarda aunque nunca se hayan abierto. */
async function keepScreens() {
  for (const url of GYM) {
    const response = await network(url);
    if (response.ok && !response.redirected) await keep(url, response);
  }
}

let keeping = null;
self.addEventListener('message', (event) => {
  if (event.data !== 'guarda-pantallas') return;
  // Con la señal a medias se queda como estaba; se intenta en la próxima apertura.
  keeping ??= keepScreens()
    .catch(() => {})
    .finally(() => (keeping = null));
  event.waitUntil(keeping);
});

async function asset(request) {
  const cached = await caches.match(request);
  if (!cached) return store(request, await fetch(request));
  // El programa que analiza el video lee sus datos de su propia dirección, después del «#». La copia
  // trae la dirección con que se guardó, que no los tiene; una respuesta nueva toma la de ahora.
  return request.destination === 'worker' ? new Response(cached.body, cached) : cached;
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
  const gym = GYM.includes(url.pathname);
  if (request.mode === 'navigate') {
    event.respondWith(gym ? gymPage(event, url.pathname) : page(event));
  } else if (
    gym &&
    request.headers.has('RSC') &&
    !request.headers.has('Next-Router-Prefetch')
  ) {
    event.respondWith(step(request, url.pathname));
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
