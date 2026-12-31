/** El cardio guardado en el teléfono: sin señal no se pierde y nada se sube dos veces. */
import { beforeEach, expect, test, vi } from 'vitest';
import type { CardioLog } from '../lib/cardio/cardio';
import { CardioShelf } from '../lib/cardio/shelf';

const log = (id: string, over: Partial<CardioLog> = {}): CardioLog => ({
  id, day: '2026-12-24', kind: 'correr', minutes: 30, effort: 'medium', km: null, at: '2026-12-25T18:00:00.000Z', ...over,
});

const data = new Map<string, string>();
const box = {
  getItem: (key: string) => data.get(key) ?? null,
  setItem: (key: string, value: string) => void data.set(key, value),
};

/** Un servidor de mentira: guarda por `id`, como el de verdad. */
let server: Map<string, CardioLog>;
let mode: 'ok' | 'offline' | 'signed-out' | 'refuses';
let calls: string[];
const fetcher = vi.fn(async (url: string | URL | Request, init: RequestInit = {}) => {
  const method = init.method ?? 'GET';
  calls.push(`${method} ${String(url)}`);
  if (mode === 'offline') throw new TypeError('Failed to fetch');
  const status = { ok: 200, 'signed-out': 401, refuses: 400 }[mode];
  if (status !== 200) return new Response('{}', { status });
  if (method === 'POST') {
    const body = JSON.parse(String(init.body)) as CardioLog;
    server.set(body.id, body);
  }
  if (method === 'DELETE' && !server.delete(String(url).split('/').pop()!)) return new Response('{}', { status: 404 });
  return Response.json(method === 'GET' ? { logs: [...server.values()] } : { ok: true });
});

let shelf: CardioShelf;
const ids = () => shelf.list().map((one) => one.id);
beforeEach(() => {
  data.clear();
  server = new Map();
  mode = 'ok';
  calls = [];
  shelf = new CardioShelf(box, fetcher);
});

test('guarda con sus claves, en /api/cardio, y la lista va de nueva a vieja', async () => {
  server.set('vieja', log('vieja', { day: '2026-12-01' }));
  expect(await shelf.save(log('a'))).toBe('saved');
  expect(await shelf.refresh()).toBe('saved');
  expect(calls).toEqual(['POST /api/cardio', 'GET /api/cardio']);
  expect(ids()).toEqual(['a', 'vieja']);
  expect([...data.keys()].sort()).toEqual(['h83-cardio-lista', 'h83-cardio-pendientes']);
});

test('sin señal espera y sube una sola vez', async () => {
  mode = 'offline';
  expect(await shelf.save(log('a'))).toBe('waiting');
  expect(ids()).toEqual(['a']);
  mode = 'ok';
  calls = [];
  const reopened = new CardioShelf(box, fetcher);
  expect(await reopened.push()).toBe('saved');
  expect(await reopened.push()).toBe('saved');
  expect(calls).toEqual(['POST /api/cardio']);
  expect(reopened.waiting()).toBe(0);
});

test('borrar algo que aún no subía no lo deja arriba', async () => {
  mode = 'offline';
  await shelf.save(log('a'));
  await shelf.remove('a');
  expect(ids()).toEqual([]);
  expect(shelf.waiting()).toBe(1);
  mode = 'ok';
  calls = [];
  expect(await shelf.push()).toBe('saved');
  expect(calls).toEqual(['DELETE /api/cardio/a']);
  expect(server.size).toBe(0);
  expect(shelf.waiting()).toBe(0);
});

test('corregir mientras sube no pierde la corrección', async () => {
  const first = shelf.save(log('a', { minutes: 30 }));
  const second = shelf.save(log('a', { minutes: 45 }));
  await Promise.all([first, second]);
  expect(server.get('a')).toMatchObject({ minutes: 45 });
  expect(shelf.list()).toMatchObject([{ minutes: 45 }]);
  expect(shelf.waiting()).toBe(0);
});

test.each([
  ['signed-out', 'signed-out', 1],
  ['refuses', 'refused', 0],
] as const)('si el servidor contesta %s queda %s', async (answer, state, waiting) => {
  mode = answer;
  expect(await shelf.save(log('a'))).toBe(state);
  expect(shelf.waiting()).toBe(waiting);
});

test('si algo se rechaza, traer la lista no lo calla', async () => {
  mode = 'offline';
  await shelf.save(log('a'));
  mode = 'ok';
  fetcher.mockImplementationOnce(async () => new Response('{}', { status: 400 }));
  expect(await shelf.refresh()).toBe('refused');
  expect(ids()).toEqual([]);
});
