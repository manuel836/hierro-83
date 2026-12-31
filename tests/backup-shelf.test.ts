/** El almacén de las copias: cuánto gasta y que nunca conteste con una lista vieja. */
import { beforeEach, describe, expect, test, vi } from 'vitest';
import type { SavedCopy, ShelfCache } from '../lib/backup/shelf';

const files = new Map<string, Uint8Array>();
const calls: string[] = [];
let down = false;
const op = (name: string) => {
  calls.push(name);
  if (down) throw new Error('bloqueado');
};

vi.mock('@vercel/blob', () => {
  class BlobNotFoundError extends Error {}
  return {
    BlobNotFoundError,
    put: async (path: string, body: Uint8Array) => {
      op('put');
      if (files.has(path)) throw new Error('This blob already exists');
      files.set(path, body);
    },
    list: async ({ prefix }: { prefix: string }) => {
      op('list');
      const found = [...files.keys()].filter((path) => path.startsWith(prefix));
      await Promise.resolve();
      return { blobs: found.map((pathname) => ({ pathname, url: `https://x/${pathname}` })), hasMore: false };
    },
    head: async (path: string) => {
      op('head');
      if (!files.has(path)) throw new BlobNotFoundError();
    },
    get: async (url: string, options: object) => {
      op('get');
      expect(options).not.toHaveProperty('useCache');
      const bytes = files.get(url.replace('https://x/', ''));
      return bytes ? { statusCode: 200, stream: new Blob([Buffer.from(bytes)]).stream() } : null;
    },
    del: async (paths: string[]) => {
      op('del');
      for (const path of paths) files.delete(path);
    },
  };
});

const revalidateTag = vi.fn();
const unstable_cache = vi.fn((load: () => unknown, ..._rest: unknown[]) => load);
vi.mock('next/cache', () => ({
  revalidateTag: (...args: unknown[]) => revalidateTag(...args),
  unstable_cache: (load: () => unknown, ...rest: unknown[]) => unstable_cache(load, ...rest),
}));

const { userShelf } = await import('../lib/backup/shelf');

const ME = '11111111-1111-4111-8111-111111111111';
const OTHER = '22222222-2222-4222-8222-222222222222';
const DAY = '2026-12-31';
const bytes = new Uint8Array([1, 2]);

/** Recuerda hasta que se le diga, como la de Next. */
function fakeCache(): ShelfCache {
  const kept = new Map<string, SavedCopy[]>();
  return {
    read: async (userId, load) => {
      if (!kept.has(userId)) kept.set(userId, await load());
      return kept.get(userId)!;
    },
    expire: (userId) => void kept.delete(userId),
  };
}

beforeEach(() => {
  files.clear();
  calls.length = 0;
  down = false;
  vi.clearAllMocks();
});

describe('el almacén', () => {
  test('preguntar muchas veces lista una; a la vez, también', async () => {
    const cache = fakeCache();
    await Promise.all([userShelf(ME, cache).days(), userShelf(ME, cache).days()]);
    await userShelf(ME, cache).days();
    expect(calls).toEqual(['list']);
  });

  test('escribir y quitar se ven al instante', async () => {
    const shelf = userShelf(ME, fakeCache());
    expect(await shelf.days()).toEqual([]);
    expect(await shelf.write(DAY, bytes)).toBe(true);
    expect(await shelf.days()).toEqual([DAY]);
    await shelf.drop([DAY]);
    expect(await shelf.days()).toEqual([]);
  });

  test('una lista pedida antes de escribir no la ve quien pregunta después', async () => {
    const shelf = userShelf(ME, fakeCache());
    const before = shelf.days();
    await shelf.write(DAY, bytes);
    await before;
    expect(await shelf.days()).toEqual([DAY]);
  });

  test('leer usa la dirección de la lista, sin preguntar otra vez', async () => {
    const shelf = userShelf(ME, fakeCache());
    await shelf.write(DAY, bytes);
    await shelf.days();
    calls.length = 0;
    expect(await shelf.read(DAY)).toEqual(bytes);
    expect(calls).toEqual(['get']);
    expect(await shelf.read('2020-01-01')).toBeNull();
    // La quitaron por otro lado: la lista se corrige.
    files.clear();
    expect(await shelf.read(DAY)).toBeNull();
    expect(await shelf.days()).toEqual([]);
  });

  test('si ya existe se queda la que está, y la lista vieja se olvida', async () => {
    const shelf = userShelf(ME, fakeCache());
    await shelf.days();
    files.set(`${ME}/${DAY}.json.gz`, bytes);
    expect(await shelf.write(DAY, new Uint8Array([9]))).toBe(false);
    expect(await shelf.read(DAY)).toEqual(bytes);
  });

  test('una falla de verdad se informa', async () => {
    down = true;
    await expect(userShelf(ME, fakeCache()).write(DAY, bytes)).rejects.toThrow('bloqueado');
  });

  test('borrar todo no confía en la lista guardada ni toca lo de otra persona', async () => {
    const shelf = userShelf(ME, fakeCache());
    await shelf.days();
    files.set(`${ME}/${DAY}.json.gz`, bytes);
    files.set(`${OTHER}/${DAY}.json.gz`, bytes);
    await shelf.removeAll();
    expect([...files.keys()]).toEqual([`${OTHER}/${DAY}.json.gz`]);
  });

  test('nada se sale de la carpeta', async () => {
    const shelf = userShelf(ME, fakeCache());
    for (const day of [`../${OTHER}/${DAY}`, '', '2026-02-30']) {
      await expect(shelf.write(day, bytes)).rejects.toThrow('forbidden_path');
      await expect(shelf.read(day)).rejects.toThrow('forbidden_path');
    }
    expect(() => userShelf('../x')).toThrow('forbidden_path');
    expect(calls).toEqual([]);
  });

  test('con la caché de Next: una etiqueta por persona, que expira en el acto', async () => {
    const shelf = userShelf(ME);
    await shelf.days();
    expect(unstable_cache.mock.calls[0].slice(1)).toEqual([
      ['respaldo', ME],
      { tags: [`respaldo-${ME}`], revalidate: false },
    ]);
    await shelf.write(DAY, bytes);
    expect(revalidateTag).toHaveBeenCalledWith(`respaldo-${ME}`, { expire: 0 });
  });
});
