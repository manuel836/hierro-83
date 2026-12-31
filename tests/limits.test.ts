/** Topes por cuenta y día: cuándo se cuenta, qué se contesta y que la base diga lo mismo. */
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { makeBackup } from '../lib/backup/store';
import type { Shelf } from '../lib/backup/shelf';
import type { DbClient } from '../lib/db/client';
import { limitText, REQUEST_LIMITS } from '../lib/limits/kinds';
import { takeRequest } from '../lib/limits/store';

const state = vi.hoisted(() => ({
  /** El código con el que contesta take_request; null: queda lugar. */
  code: null as string | null,
  kinds: [] as string[],
  /** Lo que se tocó después de pedir lugar. */
  touched: [] as string[],
  own: null as object | null,
}));

vi.mock('../lib/db/server', () => ({
  getServerClient: () => ({
    auth: { getUser: async () => ({ data: { user: { id: 'ana' } } }) },
    rpc: async (name: string, args: { p_kind: string }) => {
      expect(name).toBe('take_request');
      state.kinds.push(args.p_kind);
      return state.code ? { data: null, error: { code: state.code } } : { data: 1, error: null };
    },
    from: (table: string) => {
      state.touched.push(table);
      throw new Error('sin base');
    },
    storage: {
      from: () => {
        state.touched.push('storage');
        return { createSignedUpload: async () => ({ data: { signedUrl: 'u', fields: {} }, error: null }) };
      },
    },
  }),
}));
vi.mock('../lib/foods/store', () => ({ findOwnByBarcode: async () => state.own }));
vi.mock('../lib/foods/openfoodfacts', () => ({
  lookupBarcode: async () => {
    state.touched.push('openfoodfacts');
    return { kind: 'not_found' };
  },
}));

beforeEach(() => {
  Object.assign(state, { code: null, kinds: [], touched: [], own: null });
  vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => vi.restoreAllMocks());

const answering = (code: string | null) =>
  ({ rpc: async () => ({ data: code ? null : 3, error: code ? { code } : null }) }) as unknown as DbClient;

describe('takeRequest', () => {
  test('al llegar al tope lanza 429 too_many', async () => {
    await expect(takeRequest(answering('PT429'), 'export')).rejects.toMatchObject({ status: 429, code: 'too_many' });
  });

  test('si queda lugar no dice nada', async () => {
    await expect(takeRequest(answering(null), 'export')).resolves.toBeUndefined();
    expect(console.error).not.toHaveBeenCalled();
  });

  test('si la base no puede contar, deja pasar y lo anota', async () => {
    // PGRST202: la función no existe porque falta la migración.
    await expect(takeRequest(answering('PGRST202'), 'upload')).resolves.toBeUndefined();
    expect(console.error).toHaveBeenLastCalledWith(expect.any(String), 'upload', 'PGRST202');
    const down = { rpc: () => Promise.reject(new TypeError('fetch failed')) } as unknown as DbClient;
    await expect(takeRequest(down, 'upload')).resolves.toBeUndefined();
    expect(console.error).toHaveBeenCalledTimes(2);
  });
});

test('la base topa con los mismos usos y números', () => {
  const sql = readFileSync('db/migrations/0014_request_limits.sql', 'utf8');
  const inSql = Object.fromEntries([...sql.matchAll(/when '(\w+)' then (\d+)/g)].map(([, k, n]) => [k, Number(n)]));
  expect(inSql).toEqual(REQUEST_LIMITS);
  const checked = [.../kind in \(([^)]*)\)/.exec(sql)![1].matchAll(/'(\w+)'/g)].map(([, kind]) => kind);
  expect(checked.sort()).toEqual(Object.keys(REQUEST_LIMITS).sort());
});

test('el texto dice cuándo se renueva', () => {
  expect(limitText('6:00 p.m.')).toBe('Ya lo hiciste muchas veces hoy. Se renueva a las 6:00 p.m.');
});

const post = (body: unknown) =>
  new Request('http://app', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
const SET = '11111111-1111-4111-8111-111111111111';

const ROUTES: Array<[string, string, () => Promise<Response>]> = [
  ['exportar', 'export', async () => (await import('../app/api/export/route')).GET()],
  [
    'importar',
    'import',
    async () => (await import('../app/api/import/strong/route')).POST(post({ csv: 'Date', weightUnit: 'kg' })),
  ],
  [
    'comparar una copia',
    'restore',
    async () => (await import('../app/api/backup/compare/route')).POST(post({ day: '2026-12-30' })),
  ],
  [
    'recuperar',
    'restore',
    async () => {
      const { POST } = await import('../app/api/backup/restore/route');
      return POST(new Request('http://app?groups=cuerpo', { method: 'POST', body: '{}' }));
    },
  ],
  [
    'un código de fuera',
    'barcode',
    async () => {
      const { GET } = await import('../app/api/foods/barcode/[code]/route');
      return GET(new Request('http://app'), { params: Promise.resolve({ code: '0036000291452' }) });
    },
  ],
  [
    'subir una foto',
    'upload',
    async () => {
      const { POST } = await import('../app/api/progress/photos/upload/route');
      return POST(post({ logDate: '2026-12-30', side: 'front', contentType: 'image/jpeg', sizeBytes: 1000 }));
    },
  ],
  [
    'subir un video',
    'upload',
    async () => {
      const { POST } = await import('../app/api/sets/[id]/video/route');
      return POST(post({ mimeType: 'video/mp4', sizeBytes: 1000 }), { params: Promise.resolve({ id: SET }) });
    },
  ],
];

describe.each(ROUTES)('%s', (_name, kind, call) => {
  test(`con el tope de «${kind}» lleno contesta 429 y no hace nada`, async () => {
    state.code = 'PT429';
    const res = await call();
    expect(res.status).toBe(429);
    expect(await res.json()).toEqual({ error: 'too_many' });
    expect(state.kinds).toEqual([kind]);
    expect(state.touched).toEqual([]);
  });
});

test('un código que ya es suyo no gasta', async () => {
  state.own = { id: 'x' };
  state.code = 'PT429';
  const { GET } = await import('../app/api/foods/barcode/[code]/route');
  const res = await GET(new Request('http://app'), { params: Promise.resolve({ code: '0036000291452' }) });
  expect(res.status).toBe(200);
  expect(state.kinds).toEqual([]);
});

describe('la copia del día', () => {
  const NOW = new Date('2026-12-31T18:00:00Z');
  const shelf = (days: string[]) => ({ days: async () => days, write: vi.fn(), drop: vi.fn() }) as unknown as Shelf;
  const client = (code: string) => {
    const rpc = vi.fn(async () => ({ data: null, error: { code } }));
    const from = vi.fn();
    return { rpc, from, db: { rpc, from } as unknown as DbClient };
  };

  test('si la de hoy ya está, no gasta', async () => {
    const { db, rpc } = client('PT429');
    expect(await makeBackup(db, 'ana', shelf(['2026-12-31']), NOW)).toEqual({ day: '2026-12-31', made: false });
    expect(rpc).not.toHaveBeenCalled();
  });

  test('si falta y ya no quedan, no lee la base ni escribe', async () => {
    const { db, rpc, from } = client('PT429');
    const empty = shelf(['2026-12-30']);
    await expect(makeBackup(db, 'ana', empty, NOW)).rejects.toMatchObject({ status: 429 });
    expect(rpc).toHaveBeenCalledWith('take_request', { p_kind: 'backup' });
    expect(from).not.toHaveBeenCalled();
    expect(empty.write).not.toHaveBeenCalled();
  });
});
