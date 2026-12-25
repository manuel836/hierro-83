/** Los análisis guardados en el teléfono: sin señal no se pierde nada, y nada se sube dos veces. */
import { beforeEach, describe, expect, test, vi } from 'vitest';
import type { LoggedSet } from '../lib/technique/log';
import { Shelf } from '../lib/technique/shelf';
import { forgetPerson } from '../lib/device';

const set = (clientId: string, over: Partial<LoggedSet> = {}): LoggedSet => ({
  clientId,
  setClientId: null,
  lift: 'squat',
  kg: 100,
  day: '2026-12-24',
  reps: [{ cm: 60, up: 0.5, down: 1, pause: 0, drift: 3, depth: null, lean: null, mark: null }],
  thigh: null,
  ...over,
});

class Box {
  data = new Map<string, string>();
  get length() {
    return this.data.size;
  }
  key = (i: number) => [...this.data.keys()][i] ?? null;
  getItem = (key: string) => this.data.get(key) ?? null;
  setItem = (key: string, value: string) => void this.data.set(key, value);
  removeItem = (key: string) => void this.data.delete(key);
}

/** Un servidor de mentira: guarda por `clientId`, como el de verdad. */
let server: Map<string, LoggedSet>;
let mode: 'ok' | 'offline' | 'signed-out' | 'broken' | 'refuses';
let calls: string[];
const fetcher = vi.fn(async (url: string | URL | Request, init: RequestInit = {}) => {
  const method = init.method ?? 'GET';
  calls.push(`${method} ${String(url)}`);
  if (mode === 'offline') throw new TypeError('Failed to fetch');
  const status = { ok: 200, 'signed-out': 401, broken: 500, refuses: 400 }[mode];
  if (status !== 200) return new Response('{}', { status });
  if (method === 'POST') {
    const body = JSON.parse(String(init.body)) as LoggedSet;
    server.set(body.clientId, body);
  }
  if (method === 'DELETE' && !server.delete(String(url).split('/').pop()!)) return new Response('{}', { status: 404 });
  return Response.json(method === 'GET' ? { sets: [...server.values()] } : { ok: true });
});

let box: Box;
let shelf: Shelf;
const ids = (one = shelf) => one.list().map((s) => s.clientId);
beforeEach(() => {
  fetcher.mockClear();
  server = new Map();
  mode = 'ok';
  calls = [];
  box = new Box();
  shelf = new Shelf(box, fetcher);
});

test('con señal se guarda arriba y aquí', async () => {
  expect(await shelf.save(set('a'))).toBe('saved');
  expect([...server.keys()]).toEqual(['a']);
  expect(ids()).toEqual(['a']);
  expect(shelf.waiting()).toBe(0);
});

describe('sin señal', () => {
  test('se ve en la lista, espera, y sube una sola vez aunque la app se haya cerrado', async () => {
    mode = 'offline';
    expect(await shelf.save(set('a'))).toBe('waiting');
    expect(ids()).toEqual(['a']);
    expect(shelf.waiting()).toBe(1);

    mode = 'ok';
    const reopened = new Shelf(box, fetcher);
    expect(ids(reopened)).toEqual(['a']);
    calls = [];
    expect(await reopened.refresh()).toBe('saved');
    expect(await reopened.refresh()).toBe('saved');
    expect(calls.filter((call) => call.startsWith('POST'))).toHaveLength(1);
    expect(ids(reopened)).toEqual(['a']);
  });

  test('corregir antes de que suba deja solo lo último; quitar lo que no subió no deja nada', async () => {
    mode = 'offline';
    await shelf.save(set('a', { kg: null }));
    await shelf.save(set('a', { kg: 120 }));
    await shelf.save(set('b'));
    await shelf.remove('b');
    expect(shelf.list()).toMatchObject([{ clientId: 'a', kg: 120 }]);
    mode = 'ok';
    expect(await shelf.push()).toBe('saved');
    expect([...server.values()]).toMatchObject([{ clientId: 'a', kg: 120 }]);
  });

  test('la lista de antes se puede ver', async () => {
    server.set('vieja', set('vieja', { day: '2026-12-01' }));
    await shelf.refresh();
    mode = 'offline';
    expect(await shelf.refresh()).toBe('waiting');
    expect(ids()).toEqual(['vieja']);
  });
});

test.each([
  ['signed-out', 'signed-out', 1],
  ['broken', 'waiting', 1],
  // Nunca va a pasar: insistir taparía a los demás, pero hay que decirlo.
  ['refuses', 'refused', 0],
] as const)('si el servidor contesta %s queda %s', async (answer, state, waiting) => {
  mode = answer;
  expect(await shelf.save(set('a'))).toBe(state);
  expect(shelf.waiting()).toBe(waiting);
});

test('un rechazo no se confunde con los que sí se guardan después', async () => {
  mode = 'offline';
  await shelf.save(set('malo'));
  await shelf.save(set('bueno'));
  fetcher.mockImplementationOnce(async () => new Response('{}', { status: 400 }));
  mode = 'ok';
  expect(await shelf.push()).toBe('refused');
  expect([...server.keys()]).toEqual(['bueno']);
  expect(ids()).toEqual(['bueno']);
});

test('lo que venía en camino cuando salió de la cuenta no se escribe', async () => {
  box.setItem('h83-cuenta', 'ana');
  server.set('de-ana', set('de-ana'));
  let arrive = () => {};
  const answer = fetcher.getMockImplementation()!;
  fetcher.mockImplementationOnce(async (...request) => {
    await new Promise<void>((resolve) => (arrive = resolve));
    return answer(...request);
  });
  const refreshing = shelf.refresh();
  await vi.waitFor(() => expect(fetcher).toHaveBeenCalled());
  forgetPerson(box);
  arrive();
  expect(await refreshing).toBe('signed-out');
  expect(ids()).toEqual([]);
});

describe('con otra pestaña abierta', () => {
  test('sube cuando le toca su turno', async () => {
    const request = vi.fn(async (_name: string, _options: object, work: () => Promise<string>) => work());
    vi.stubGlobal('navigator', { locks: { request } });
    expect(await shelf.save(set('a'))).toBe('saved');
    expect(request).toHaveBeenCalledOnce();
    vi.unstubAllGlobals();
  });

  test('si la otra no suelta el turno, no se queda esperando para siempre', async () => {
    const request = (_name: string, { signal }: { signal: AbortSignal }) =>
      new Promise((_, reject) => signal.addEventListener('abort', () => reject(signal.reason)));
    vi.stubGlobal('navigator', { locks: { request } });
    const soon = vi.spyOn(AbortSignal, 'timeout').mockImplementation(() => AbortSignal.abort());
    soon.mockImplementationOnce(() => {
      const control = new AbortController();
      setTimeout(() => control.abort(), 5);
      return control.signal;
    });
    expect(await shelf.save(set('a'))).toBe('waiting');
    expect(shelf.waiting()).toBe(1);
    soon.mockRestore();
    vi.unstubAllGlobals();
  });
});

test('quitar lo borra arriba y aquí; si ya no estaba arriba, también cuenta', async () => {
  await shelf.save(set('a'));
  await shelf.save(set('b'));
  expect(await shelf.remove('a')).toBe('saved');
  expect([...server.keys()]).toEqual(['b']);
  server.clear();
  expect(await shelf.remove('b')).toBe('saved');
  expect(ids()).toEqual([]);
});

test('corregir mientras sube no pierde la corrección', async () => {
  const first = shelf.save(set('a', { kg: 100 }));
  const second = shelf.save(set('a', { kg: 105 }));
  await Promise.all([first, second]);
  expect(server.get('a')).toMatchObject({ kg: 105 });
  expect(shelf.list()).toMatchObject([{ kg: 105 }]);
  expect(shelf.waiting()).toBe(0);
});

test('guardar mientras llega la lista no pierde lo recién guardado', async () => {
  server.set('vieja', set('vieja', { day: '2026-12-01' }));
  const refreshing = shelf.refresh();
  await shelf.save(set('nueva'));
  await refreshing;
  expect(ids()).toEqual(['nueva', 'vieja']);
});

test('van de nueva a vieja, y la misma lista es el mismo objeto', async () => {
  await shelf.save(set('vieja', { day: '2026-12-01' }));
  await shelf.save(set('nueva'));
  await shelf.save(set('media', { day: '2026-12-10' }));
  expect(ids()).toEqual(['nueva', 'media', 'vieja']);
  expect(shelf.list()).toBe(shelf.list());
});

test('avisa cuando cambia', async () => {
  const listener = vi.fn();
  const stop = shelf.subscribe(listener);
  await shelf.save(set('a'));
  expect(listener).toHaveBeenCalled();
  stop();
  listener.mockClear();
  await shelf.save(set('b'));
  expect(listener).not.toHaveBeenCalled();
});

test('otra cuenta en el mismo teléfono no ve ni sube lo de la anterior', async () => {
  mode = 'offline';
  await shelf.save(set('a'));
  forgetPerson(box);
  expect(ids()).toEqual([]);
  mode = 'ok';
  await shelf.refresh();
  expect(server.size).toBe(0);
});

test('con el almacenamiento roto o bloqueado sigue funcionando', async () => {
  box.setItem('h83-tecnica-lista', '{no es json');
  box.setItem('h83-tecnica-pendientes', '7');
  expect(ids()).toEqual([]);
  expect(await shelf.save(set('a'))).toBe('saved');
  expect(ids()).toEqual(['a']);

  const blocked = new Shelf(
    {
      getItem: () => {
        throw new Error('bloqueado');
      },
      setItem: () => {
        throw new Error('lleno');
      },
    },
    fetcher,
  );
  expect(await blocked.save(set('b'))).toBe('saved');
  expect(server.has('b')).toBe(true);
  expect(ids(blocked)).toEqual(['b']);
  // Sin señal y sin dónde anotarlo, se perdería al cerrar: no se puede decir que quedó en el teléfono.
  mode = 'offline';
  expect(await blocked.save(set('c'))).toBe('unsafe');
});
