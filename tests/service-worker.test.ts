/**
 * El guardián de la app (public/sw.js) con una red y una caché falsas: qué se abre sin señal, con
 * señal que no contesta y cuando se publica una versión nueva a medias.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { runInNewContext } from 'node:vm';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';

const SOURCE = readFileSync(resolve(__dirname, '../public/sw.js'), 'utf8');
const ORIGIN = 'https://app.test';

type Network = 'ok' | 'off' | 'silent' | 'html-only' | 'broken' | 'part-missing';
let network: Network;
/** El teléfono ya no tiene espacio. */
let full: boolean;
/** Lo publicado: el nombre de sus partes cambia con la versión. */
let version: number;
let asked: string[];
let store: Map<string, Response>;
let on: Record<string, (event: never) => void>;
let background: Promise<unknown>[];

const path = (request: unknown) =>
  new URL(typeof request === 'string' ? request : (request as Request).url, ORIGIN).pathname;

async function fetcher(request: unknown): Promise<Response> {
  const name = path(request);
  asked.push(name);
  if (network === 'off') throw new TypeError('sin red');
  if (network === 'silent') return new Promise(() => {});
  if (name.startsWith('/_next/')) {
    if (network === 'html-only') throw new TypeError('se cortó');
    if (network === 'part-missing' && name.endsWith('comun.js')) return new Response('', { status: 404 });
    // Una parte puede cargar otra al usarse, y esa volver a nombrarla.
    if (name.endsWith('comun.js')) return new Response('new Worker("static/video.js")');
    if (name.endsWith('video.js')) return new Response('importa("static/comun.js")');
    return new Response(`parte de ${name}`);
  }
  if (network === 'broken') return new Response('error', { status: 503 });
  return new Response(
    `v${version} <script src="/_next/static/comun.js"></script><script src="/_next/static/v${version}.js"></script>`,
  );
}

function start() {
  const cache = {
    match: async (request: unknown) => store.get(path(request))?.clone(),
    put: async (request: unknown, response: Response) => {
      if (full) throw new DOMException('lleno', 'QuotaExceededError');
      store.set(path(request), response);
    },
    add: async (request: unknown) => {
      const response = await fetcher(request);
      if (!response.ok) throw new TypeError('no llegó');
      store.set(path(request), response);
    },
  };
  on = {};
  runInNewContext(SOURCE, {
    console,
    URL,
    Date,
    Response,
    setTimeout,
    clearTimeout,
    fetch: fetcher,
    caches: { open: async () => cache, match: cache.match, keys: async () => [], delete: async () => true },
    self: {
      addEventListener: (name: string, handler: (event: never) => void) => (on[name] = handler),
      location: { origin: ORIGIN },
      skipWaiting: async () => {},
      clients: { claim: async () => {} },
    },
  });
}

/** undefined: el guardián no se mete y lo resuelve el navegador. */
function request(name: string, headers: Record<string, string> = {}, mode = 'cors') {
  let answer: Promise<Response> | undefined;
  on.fetch({
    request: { method: 'GET', url: ORIGIN + name, mode, headers: new Headers(headers) },
    respondWith: (response: Promise<Response>) => (answer = response),
    waitUntil: (work: Promise<unknown>) => background.push(work),
  } as never);
  return answer;
}
const open = (name: string) => request(name, {}, 'navigate')!;
/** Tocar un enlace: Next pide solo los datos de la pantalla. */
const tap = (name: string) => request(`${name}?_rsc=1`, { RSC: '1' });

/** Cuánto tardó, con el reloj simulado, y lo que contestó. */
async function timed(answer: Promise<Response>) {
  const from = Date.now();
  let at = 0;
  void answer.finally(() => (at = Date.now())).catch(() => {});
  await vi.advanceTimersByTimeAsync(20_000);
  const response = await answer;
  return { ms: at - from, response };
}
const text = async (name: string) => (await timed(open(name))).response.text();
const parts = (html: string) => [...html.matchAll(/\/_next[^"]+/g)].map(([part]) => part);
/** Abre y además tiene todo lo que carga. */
async function whole(name: string) {
  const html = await text(name);
  for (const part of parts(html)) await request(part);
  return html.slice(0, 2);
}
async function keepScreens() {
  let work: Promise<unknown> | undefined;
  on.message({ data: 'guarda-pantallas', waitUntil: (done: Promise<unknown>) => (work = done) } as never);
  await work;
}

beforeEach(() => {
  vi.useFakeTimers();
  network = 'ok';
  full = false;
  version = 1;
  asked = [];
  store = new Map();
  background = [];
  start();
});
afterEach(() => {
  vi.useRealTimers();
});

describe('sin señal', () => {
  test('las pantallas del entreno abren completas aunque nunca se hayan visitado', async () => {
    await keepScreens();
    network = 'off';
    for (const name of ['/hoy', '/entreno', '/entreno/sesion', '/entreno/tecnica', '/entreno/competencia']) {
      expect(await whole(name)).toBe('v1');
    }
    expect((await open('/')).headers.get('location')).toBe(`${ORIGIN}/hoy`);
  });

  test('también lo que una parte carga después, como el programa que analiza el video', async () => {
    await keepScreens();
    network = 'off';
    expect(await (await request('/_next/static/video.js')!).text()).toContain('importa');
  });

  test('una que nunca se abrió lo dice y deja regresar, y no se guarda', async () => {
    await keepScreens();
    network = 'off';
    const response = await open('/progreso');
    expect([response.status, response.headers.get('content-type')]).toEqual([503, 'text/html; charset=utf-8']);
    expect(await response.text()).toMatch(/Sin señal[\s\S]*href="\/entreno"/);
    network = 'ok';
    expect((await text('/progreso')).slice(0, 2)).toBe('v1');
  });
});

describe('versión nueva', () => {
  test('con buena señal se ve de una vez', async () => {
    await keepScreens();
    version = 2;
    const { ms, response } = await timed(open('/hoy'));
    expect([ms, (await response.text()).slice(0, 2)]).toEqual([0, 'v2']);
    network = 'off';
    expect(await whole('/hoy')).toBe('v2');
  });

  test('a medias no reemplaza a la que ya funciona', async () => {
    await keepScreens();
    version = 2;
    network = 'html-only';
    expect(await whole('/hoy')).toBe('v1');
    await keepScreens();
    network = 'off';
    expect(await whole('/hoy')).toBe('v1');
    // En cuanto llega entera, sí.
    network = 'ok';
    expect(await whole('/hoy')).toBe('v2');
  });

  test('ni un teléfono lleno ni una parte que no existe dejan a nadie en la vieja', async () => {
    await keepScreens();
    version = 2;
    full = true;
    expect((await text('/hoy')).slice(0, 2)).toBe('v2');
    full = false;
    store.delete('/_next/static/comun.js');
    version = 3;
    network = 'part-missing';
    expect((await text('/hoy')).slice(0, 2)).toBe('v3');
    expect(store.has('/hoy')).toBe(true);
  });

  test('con el servidor caído sirve la guardada', async () => {
    await keepScreens();
    network = 'broken';
    expect(await whole('/entreno')).toBe('v1');
  });

  test('sin nada guardado se entrega lo que llegue', async () => {
    network = 'html-only';
    expect((await text('/hoy')).slice(0, 2)).toBe('v1');
    expect(store.has('/hoy')).toBe(false);
  });
});

describe('con señal que no contesta', () => {
  beforeEach(async () => {
    await keepScreens();
    network = 'silent';
  });

  test('abre en dos segundos y medio, y después ya no espera lo mismo', async () => {
    expect((await timed(open('/hoy'))).ms).toBe(2500);
    // Pasaron más de 17 s desde entonces, y sigue sin contestar.
    expect((await timed(open('/entreno'))).ms).toBe(300);
    network = 'ok';
    version = 2;
    expect((await (await timed(open('/hoy'))).response.text()).slice(0, 2)).toBe('v2');
    network = 'silent';
    expect((await timed(open('/hoy'))).ms).toBe(2500);
  });

  test('tocar un enlace falla a tiempo para que Next abra la página guardada', async () => {
    const { ms, response } = await timed(tap('/entreno')!);
    expect([ms, response.type]).toEqual([2500, 'error']);
    expect((await timed(open('/entreno'))).ms).toBe(300);
  });

  test('lo que Next adelanta por su cuenta no se toca', () => {
    expect(request('/entreno?_rsc=1', { RSC: '1', 'Next-Router-Prefetch': '1' })).toBeUndefined();
    expect(request('/progreso?_rsc=1', { RSC: '1' })).toBeUndefined();
    expect(request('/api/today')).toBeUndefined();
  });
});

test('con señal, tocar un enlace trae los datos de la red', async () => {
  await keepScreens();
  const { ms, response } = await timed(tap('/entreno')!);
  expect([ms, (await response.text()).slice(0, 2)]).toEqual([0, 'v1']);
});
