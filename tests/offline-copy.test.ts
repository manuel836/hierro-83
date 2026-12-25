/** Abrir Hoy y Entreno sin señal: la última respuesta del servidor (lib/offline/copy.ts). */
import { beforeEach, describe, expect, test, vi } from 'vitest';
import { getWithCopy, SignedOut } from '../lib/offline/copy';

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
