/** Medidas del análisis por video: validación, store, rutas y permisos de la migración. */
import { readFileSync } from 'node:fs';
import * as fc from 'fast-check';
import { describe, expect, test } from 'vitest';
import type { DbClient } from '../lib/db/client';
import { toLogged, type LoggedSet } from '../lib/technique/log';
import { deleteTechnique, listTechnique, saveTechnique } from '../lib/technique/store';
import { techniqueClientIdSchema, techniqueSetSchema } from '../lib/validation/technique';
import type { Analysis, Body, Lift, Rep } from '../lib/technique/types';
import { fakeDb, type Row } from './fake-db';

const USER = '11111111-1111-4111-8111-111111111111';
const OTHER = '22222222-2222-4222-8222-222222222222';
const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

const rep = {
  cm: 52.3, up: 0.451, down: 1.6, pause: 0.2, drift: 3.1, depth: 4.5, lean: 41, mark: null,
} satisfies LoggedSet['reps'][number];

const set = (patch: Partial<LoggedSet> = {}): LoggedSet => ({
  clientId: uuid(1),
  setClientId: uuid(2),
  lift: 'squat',
  kg: 100,
  day: '2026-01-10',
  reps: [rep],
  thigh: 0.91,
  ...patch,
});

const open = (seed: Record<string, Row[]> = {}, userId = USER) => {
  const { client, tables } = fakeDb(seed, userId);
  return { db: client as unknown as DbClient, tables };
};

/** El falso común solo recuerda el último `order`; aquí cuentan los dos. */
function ordered(db: DbClient): DbClient {
  const from = (table: string) => {
    const query = db.from(table) as any;
    const orders: Array<[string, number]> = [];
    let max = Infinity;
    const api: any = {
      select: () => api,
      eq: (col: string, val: unknown) => (query.eq(col, val), api),
      order: (col: string, opts?: { ascending?: boolean }) => (
        orders.push([col, opts?.ascending === false ? -1 : 1]), api
      ),
      limit: (n: number) => ((max = n), api),
      then: (resolve: (v: unknown) => void, reject: (e: unknown) => void) =>
        query.then(({ data }: { data: Row[] }) => {
          data = [...data].sort((a, b) => {
            for (const [col, sign] of orders) {
              const cmp = String(a[col]).localeCompare(String(b[col]));
              if (cmp) return cmp * sign;
            }
            return 0;
          });
          resolve({ data: data.slice(0, max), error: null });
        }, reject),
    };
    return api;
  };
  return { from } as unknown as DbClient;
}

const row = (n: number, patch: Row = {}): Row => ({
  id: `t-${n}`,
  user_id: USER,
  client_id: uuid(n),
  set_client_id: null,
  lift: 'bench',
  kg: null,
  done_on: '2026-01-01',
  reps: [rep],
  thigh: null,
  created_at: `2026-01-01T00:00:${String(n % 60).padStart(2, '0')}.000Z`,
  ...patch,
});

describe('guardar, listar y borrar', () => {
  test('guardar dos veces el mismo clientId deja una fila con lo último', async () => {
    const { db, tables } = open();
    await saveTechnique(db, USER, set());
    await saveTechnique(db, USER, set({ kg: 105, day: '2026-01-09', setClientId: null }));
    expect(tables.technique_sets).toHaveLength(1);
    expect(await listTechnique(db, USER)).toEqual([
      set({ kg: 105, day: '2026-01-09', setClientId: null }),
    ]);
    expect(tables.technique_sets[0].updated_at).toEqual(expect.any(String));
  });

  test('lista de nueva a vieja, por día y luego por alta, y convierte números', async () => {
    const { db } = open({
      technique_sets: [
        row(1, { done_on: '2026-01-02', kg: '82.50', thigh: '0.910' }),
        row(2, { done_on: '2026-01-03' }),
        row(3, { done_on: '2026-01-02' }),
      ],
    });
    const list = await listTechnique(ordered(db), USER);
    expect(list.map((s) => s.clientId)).toEqual([uuid(2), uuid(3), uuid(1)]);
    expect(list[2]).toMatchObject({ kg: 82.5, thigh: 0.91 });
    expect(list[0]).toMatchObject({ kg: null, thigh: null, setClientId: null });
  });

  test('solo las 200 más nuevas', async () => {
    const { db } = open({
      technique_sets: Array.from({ length: 205 }, (_, i) => row(i + 1)),
    });
    expect(await listTechnique(db, USER)).toHaveLength(200);
  });

  test('otra cuenta no la ve ni la borra', async () => {
    const { db, tables } = open({ technique_sets: [row(1)] }, OTHER);
    expect(await listTechnique(db, OTHER)).toEqual([]);
    await expect(deleteTechnique(db, OTHER, uuid(1))).rejects.toMatchObject({
      status: 404,
      code: 'not_found',
    });
    expect(tables.technique_sets).toHaveLength(1);
    await deleteTechnique(db, USER, uuid(1));
    expect(tables.technique_sets).toHaveLength(0);
  });
});

describe('validación', () => {
  const ok = (value: unknown) => techniqueSetSchema.safeParse(value).success;
  const inDays = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);

  test('acepta uno bueno, con nulos y en los límites', () => {
    expect(techniqueSetSchema.parse(set())).toEqual(set());
    expect(ok(set({ setClientId: null, kg: null, thigh: null }))).toBe(true);
    expect(ok(set({ kg: 1000, thigh: 1.5, day: '2000-01-01', reps: Array(60).fill(rep) }))).toBe(true);
    expect(ok(set({ day: inDays(1) }))).toBe(true);
    const low = { cm: 0, up: 0, down: null, pause: null, drift: 0, depth: -120, lean: -60, mark: 'doubt' };
    const high = { cm: 300, up: 6, down: 120, pause: 120, drift: 300, depth: null, lean: null, mark: 'failed' };
    expect(ok({ ...set(), reps: [low, high] })).toBe(true);
  });

  const bad: Array<[string, object]> = [
    ['llave de más', { video: 'x' }],
    ['clientId', { clientId: 'x' }],
    ['setClientId', { setClientId: 'x' }],
    ['setClientId ausente', { setClientId: undefined }],
    ['lift', { lift: 'curl' }],
    ['kg cero', { kg: 0 }],
    ['kg de más', { kg: 1000.5 }],
    ['kg infinito', { kg: Infinity }],
    ['kg texto', { kg: '100' }],
    ['día inexistente', { day: '2026-02-30' }],
    ['día con otro formato', { day: '1/2/2026' }],
    ['día antes de 2000', { day: '1999-12-31' }],
    ['día futuro', { day: inDays(2) }],
    ['sin repeticiones', { reps: [] }],
    ['61 repeticiones', { reps: Array(61).fill(rep) }],
    ['reps que no es arreglo', { reps: rep }],
    ['thigh corto', { thigh: 0.2 }],
    ['thigh largo', { thigh: 1.6 }],
  ];
  test.each(bad)('rechaza %s', (_name, patch) => {
    expect(ok({ ...set(), ...patch })).toBe(false);
  });

  const badReps: Array<[string, object]> = [
    ['llave de más', { height: 1 }],
    ['cm negativo', { cm: -1 }],
    ['cm de más', { cm: 301 }],
    ['cm NaN', { cm: NaN }],
    ['up', { up: 6.1 }],
    ['up nulo', { up: null }],
    ['down', { down: 121 }],
    ['pause', { pause: -1 }],
    ['drift', { drift: 301 }],
    ['depth bajo', { depth: -121 }],
    ['depth alto', { depth: 121 }],
    ['lean bajo', { lean: -61 }],
    ['lean alto', { lean: 151 }],
    ['mark', { mark: 'otra' }],
    ['mark ausente', { mark: undefined }],
  ];
  test.each(badReps)('rechaza en una repetición: %s', (_name, patch) => {
    expect(ok({ ...set(), reps: [{ ...rep, ...patch }] })).toBe(false);
  });

  test('el id de la ruta es un uuid', () => {
    expect(techniqueClientIdSchema.safeParse(uuid(1)).success).toBe(true);
    expect(techniqueClientIdSchema.safeParse('1').success).toBe(false);
  });
});

test('todo lo que sale de un análisis se acepta, aunque el modelo se haya confundido', async () => {
  const any = (min: number, max: number) => fc.double({ min, max, noNaN: true });
  const maybe = (min: number, max: number) => fc.option(any(min, max), { nil: null });
  const reps = fc.array(
    fc.record({
      rep: fc.record({
        rangeCm: any(0, 900),
        speed: any(0, 40),
        downS: maybe(0, 400),
        pauseS: maybe(0, 400),
        driftCm: any(0, 900),
        doubt: fc.constantFrom<Rep['doubt']>(null, 'hidden', 'cut'),
        failed: fc.boolean(),
      }),
      body: fc.record({ depth: maybe(-180, 180), lean: maybe(-180, 180) }),
    }),
    { minLength: 1, maxLength: 70 },
  );
  await fc.assert(
    fc.property(fc.constantFrom<Lift>('squat', 'bench', 'deadlift'), reps, maybe(0, 9), (lift, list, seen) => {
      const analysis = { lift, reps: list.map(({ rep }) => rep) } as unknown as Analysis;
      const body = { build: { seen }, reps: list.map((one) => one.body) } as unknown as Body;
      const logged = toLogged({ analysis, body }, { clientId: uuid(1), setClientId: null, kg: 100, day: '2026-01-10' });
      expect(techniqueSetSchema.safeParse(logged).error).toBeUndefined();
    }),
    { numRuns: 300 },
  );
});

describe('rutas /api/technique sin entorno de Neon', () => {
  const post = async (body: unknown) => {
    const { POST } = await import('../app/api/technique/route');
    return POST(
      new Request('http://localhost/api/technique', { method: 'POST', body: JSON.stringify(body) }),
    );
  };
  const remove = async (clientId: string) => {
    const { DELETE } = await import('../app/api/technique/[clientId]/route');
    return DELETE(new Request('http://localhost'), { params: Promise.resolve({ clientId }) });
  };

  test('cuerpo o id malos: 400 antes de tocar la base', async () => {
    for (const res of [await post({ ...set(), reps: [] }), await post(null), await remove('1')]) {
      expect(res.status).toBe(400);
      expect(await res.json()).toEqual({ error: 'invalid_input' });
    }
  });

  test('sin entorno: 500 server_error genérico', async () => {
    const { GET } = await import('../app/api/technique/route');
    for (const res of [await GET(), await post(set()), await remove(uuid(1))]) {
      expect(res.status).toBe(500);
      expect(await res.json()).toEqual({ error: 'server_error' });
    }
  });
});

describe('migración 0011', () => {
  const sql = readFileSync(new URL('../db/migrations/0011_technique.sql', import.meta.url), 'utf8');

  test('quita todos los permisos antes de dar los suyos y solo deja al dueño', () => {
    const revoke = sql.indexOf('revoke all on public.technique_sets from anonymous, authenticated');
    expect(revoke).toBeGreaterThan(-1);
    expect(sql.indexOf('grant ')).toBeGreaterThan(revoke);
    expect(sql).toContain('enable row level security');
    expect(sql).toMatch(
      /create policy "technique_sets own all"[\s\S]*using \(user_id = \(select auth\.uid\(\)\)\)\s+with check \(user_id = \(select auth\.uid\(\)\)\)/,
    );
  });
});
