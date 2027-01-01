/** Abrir Hoy y Entreno sin señal: la última respuesta del servidor (lib/offline/copy.ts). */
import { beforeEach, describe, expect, test, vi } from 'vitest';
import { editCopy, getWithCopy, onFresh, SignedOut } from '../lib/offline/copy';
import { noteAnswer, quiet } from '../lib/offline/signal';

const PATH = '/api/today';
let box: Map<string, string>;
const storage = {
  getItem: (key: string) => box.get(key) ?? null,
  setItem: (key: string, value: string) => void box.set(key, value),
};
const fetcher = vi.fn<typeof fetch>();
const get = (patienceMs = 20) => getWithCopy<{ n: number }>(PATH, { storage, fetcher, patienceMs });
const answers = (n: number) => fetcher.mockImplementationOnce(async () => Response.json({ n }));

beforeEach(() => {
  box = new Map([['h83-cuenta', 'una']]);
  fetcher.mockReset();
});

describe('la última respuesta', () => {
  test('con señal es la del servidor, y se guarda', async () => {
    answers(1);
    expect(await get()).toEqual({ body: { n: 1 }, copy: false });
    fetcher.mockRejectedValueOnce(new TypeError('sin red'));
    expect(await get()).toEqual({ body: { n: 1 }, copy: true });
  });

  test('si tarda, enseña la copia; cuando llega, la pone al día', async () => {
    answers(1);
    await get();
    let arrive = () => {};
    fetcher.mockImplementationOnce(
      () => new Promise((resolve) => (arrive = () => resolve(Response.json({ n: 2 })))),
    );
    expect(await get()).toEqual({ body: { n: 1 }, copy: true });
    arrive();
    await vi.waitFor(() => expect(box.get(`h83-copia:${PATH}`)).toBe('{"n":2}'));
  });

  test('un cambio ya guardado no lo pisa una lectura que salió antes', async () => {
    answers(1);
    await get();
    let arrive = () => {};
    fetcher.mockImplementationOnce(
      () => new Promise((resolve) => (arrive = () => resolve(Response.json({ n: 1 })))),
    );
    const old = get(1000);
    editCopy<{ n: number }>(PATH, (body) => ({ ...body, n: 5 }), storage);
    arrive();
    expect((await old).body).toEqual({ n: 5 });
    expect(box.get(`h83-copia:${PATH}`)).toBe('{"n":5}');
    // Lo que se pida después sí manda.
    answers(6);
    expect(await get()).toEqual({ body: { n: 6 }, copy: false });
  });

  test('sin copia no hay qué corregir, pero lo viejo tampoco se guarda', async () => {
    let arrive = () => {};
    fetcher.mockImplementationOnce(
      () => new Promise((resolve) => (arrive = () => resolve(Response.json({ n: 1 })))),
    );
    const old = get();
    editCopy<{ n: number }>(PATH, (body) => ({ ...body, n: 5 }), storage);
    arrive();
    await old;
    expect(box.has(`h83-copia:${PATH}`)).toBe(false);
  });

  test('avisa a la pantalla cada vez que llega algo, y una respuesta vieja no pisa a la nueva', async () => {
    const seen: number[] = [];
    const stop = onFresh<{ n: number }>(PATH, ({ n }) => seen.push(n));
    let arrive = () => {};
    fetcher.mockImplementationOnce(
      () => new Promise((resolve) => (arrive = () => resolve(Response.json({ n: 1 })))),
    );
    const old = get();
    answers(2);
    expect(await get()).toEqual({ body: { n: 2 }, copy: false });
    arrive();
    // Quien pidió primero también recibe lo más nuevo.
    expect(await old).toEqual({ body: { n: 2 }, copy: false });
    expect(seen).toEqual([2]);
    expect(box.get(`h83-copia:${PATH}`)).toBe('{"n":2}');
    stop();
    answers(3);
    await get();
    expect(seen).toEqual([2]);
  });

  test('una petición que se cansa o falla no tapa lo que otra ya trajo', async () => {
    answers(1);
    await get();
    for (const old of [() => new Promise<Response>(() => {}), () => Promise.reject(new TypeError('sin red'))]) {
      let fail = () => {};
      const wait = new Promise<void>((resolve) => (fail = resolve));
      fetcher.mockImplementationOnce(() => wait.then(old));
      const first = get(60);
      answers(2);
      await get();
      fail();
      expect(await first).toEqual({ body: { n: 2 }, copy: false });
    }
  });

  test('si la red no contesta, lo recuerda hasta que algo conteste', async () => {
    noteAnswer();
    answers(1);
    await get();
    expect(quiet()).toBe(false);
    fetcher.mockImplementationOnce(() => new Promise(() => {}));
    await get();
    expect(quiet()).toBe(true);
    answers(2);
    await get();
    expect(quiet()).toBe(false);
  });

  test('sin copia espera a la red, y si falla lo dice', async () => {
    fetcher.mockRejectedValueOnce(new TypeError('sin red'));
    await expect(get()).rejects.toThrow('sin red');
  });

  test('con el servidor caído sirve la copia; si contesta que no, no la tapa', async () => {
    answers(1);
    await get();
    fetcher.mockImplementationOnce(async () => new Response('{}', { status: 503 }));
    expect(await get()).toMatchObject({ copy: true });
    fetcher.mockImplementationOnce(async () => new Response('{}', { status: 404 }));
    await expect(get()).rejects.toThrow('http_404');
  });
});

describe('de quién es', () => {
  test('sin sesión no enseña la copia', async () => {
    answers(1);
    await get();
    fetcher.mockImplementationOnce(async () => new Response('{}', { status: 401 }));
    await expect(get()).rejects.toBeInstanceOf(SignedOut);
  });

  test('si salió de la cuenta mientras llegaba, no se guarda ni se enseña', async () => {
    fetcher.mockImplementationOnce(async () => {
      box = new Map([['h83-cuenta', 'otra']]);
      return Response.json({ n: 1 });
    });
    await expect(get()).rejects.toBeInstanceOf(SignedOut);
    expect([...box.keys()]).toEqual(['h83-cuenta']);
  });
});
