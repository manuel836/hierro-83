/** Cardio: validación, store, rutas y la migración de `effort`. */
import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import type { CardioLog } from '../lib/cardio/cardio';
import { deleteCardio, listCardio, listCardioSince, saveCardio } from '../lib/cardio/store';
import type { DbClient } from '../lib/db/client';
import { cardioIdSchema, cardioLogSchema } from '../lib/validation/cardio';
import { fakeDb, type Row } from './fake-db';

const USER = '11111111-1111-4111-8111-111111111111';
const OTHER = '22222222-2222-4222-8222-222222222222';
const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

const log = (patch: Partial<CardioLog> = {}): CardioLog => ({
  id: uuid(1), day: '2026-01-10', kind: 'bici', minutes: 30, effort: 'hard', km: 12.5, at: '2026-01-10T18:00:00.000Z', ...patch,
});

const open = (seed: Record<string, Row[]> = {}, userId = USER) => {
  const { client, tables } = fakeDb(seed, userId);
  return { db: client as unknown as DbClient, tables };
};

const row = (n: number, patch: Row = {}): Row => ({
  id: uuid(n), user_id: USER, log_date: '2026-01-01', type: 'correr', duration_min: 20, distance_km: null,
  effort: 'easy', updated_at: '2026-01-01T00:00:00+00:00', created_at: `2026-01-01T00:00:${String(n % 60).padStart(2, '0')}.000Z`, ...patch,
});

describe('guardar, listar y borrar', () => {
  test('guardar dos veces el mismo id deja una fila con lo último', async () => {
    const { db, tables } = open();
    await saveCardio(db, USER, log());
    const later = { minutes: 45, km: null, at: '2026-01-10T19:00:00.000Z' };
    await saveCardio(db, USER, log(later));
    expect(tables.cardio_logs).toHaveLength(1);
    expect(await listCardio(db, USER)).toEqual([log(later)]);
  });

  test('lee lo que ya había: tipo desconocido, sin esfuerzo y distancia como texto', async () => {
    const { db } = open({ cardio_logs: [row(1, { type: 'yoga', effort: null, distance_km: '5.00' })] });
    expect(await listCardio(db, USER)).toEqual([
      { id: uuid(1), day: '2026-01-01', kind: 'otro', minutes: 20, effort: 'medium', km: 5, at: '2026-01-01T00:00:00.000Z' },
    ]);
  });

  test('desde un día, incluido, y solo lo propio', async () => {
    const { db } = open({
      cardio_logs: [row(1), row(2, { log_date: '2026-01-05' }), row(3, { log_date: '2026-01-06', user_id: OTHER })],
    });
    expect((await listCardioSince(db, USER, '2026-01-05')).map((one) => one.id)).toEqual([uuid(2)]);
  });

  test('pide de nuevo a viejo, por día y luego por alta, y hasta 1000', async () => {
    const asked: unknown[] = [];
    const query: any = {
      select: (columns: string) => (asked.push(columns), query),
      eq: () => query,
      order: (column: string, opts: object) => (asked.push([column, opts]), query),
      limit: async (n: number) => (asked.push(n), { data: [], error: null }),
    };
    await listCardio({ from: () => query } as unknown as DbClient, USER);
    expect(asked).toEqual([
      'id,log_date,type,duration_min,distance_km,effort,updated_at',
      ['log_date', { ascending: false }],
      ['created_at', { ascending: false }],
      1000,
    ]);
  });

  test('un cambio viejo no pisa a uno más nuevo de otro teléfono', async () => {
    const { db } = open();
    const newer = log({ minutes: 45, at: '2026-01-10T19:00:00.000Z' });
    await saveCardio(db, USER, newer);
    await saveCardio(db, USER, log({ minutes: 10 }));
    expect(await listCardio(db, USER)).toEqual([newer]);
  });

  test('un reloj adelantado no le gana a lo que se corrija después', async () => {
    const { db } = open();
    await saveCardio(db, USER, log({ at: '2999-01-01T00:00:00.000Z' }));
    await saveCardio(db, USER, log({ minutes: 45, at: new Date(Date.now() + 1000).toISOString() }));
    expect(await listCardio(db, USER)).toMatchObject([{ minutes: 45 }]);
  });

  test('el id de otra cuenta no se toca', async () => {
    const { db, tables } = open({ cardio_logs: [row(1)] }, OTHER);
    await saveCardio(db, OTHER, log({ at: new Date().toISOString() }));
    expect(tables.cardio_logs).toEqual([row(1)]);
  });

  test('si la base falla, avisa', async () => {
    const query: any = { update: () => query, eq: () => query, lte: () => query, select: async () => ({ data: null, error: { code: 'PGRST204' } }) };
    await expect(saveCardio({ from: () => query } as unknown as DbClient, USER, log())).rejects.toThrow('cardio_save_failed');
  });

  test('otra cuenta no lo borra', async () => {
    const { db, tables } = open({ cardio_logs: [row(1)] }, OTHER);
    await expect(deleteCardio(db, OTHER, uuid(1))).rejects.toMatchObject({ status: 404, code: 'not_found' });
    expect(tables.cardio_logs).toHaveLength(1);
    await deleteCardio(db, USER, uuid(1));
    expect(tables.cardio_logs).toHaveLength(0);
  });
});

describe('validación', () => {
  const ok = (value: unknown) => cardioLogSchema.safeParse(value).success;
  const inDays = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);

  test('acepta uno bueno y en los límites', () => {
    expect(cardioLogSchema.parse(log())).toEqual(log());
    for (const patch of [{ km: null }, { km: 0.01 }, { km: 300 }, { km: 4.35 }, { minutes: 1 }, { minutes: 600 }]) {
      expect(ok(log(patch))).toBe(true);
    }
  });

  const bad: Array<[string, object]> = [
    ['llave de más', { kcal: 300 }],
    ['id', { id: 'x' }],
    ['día inexistente', { day: '2026-02-30' }],
    ['día futuro', { day: inDays(3) }],
    ['tipo', { kind: 'yoga' }],
    ['cero minutos', { minutes: 0 }],
    ['minutos de más', { minutes: 601 }],
    ['minutos a medias', { minutes: 30.5 }],
    ['esfuerzo', { effort: 'max' }],
    ['hora del cambio', { at: 'ayer' }],
    ['km cero', { km: 0 }],
    ['km de más', { km: 300.01 }],
    ['km con tres decimales', { km: 1.234 }],
    ['km ausente', { km: undefined }],
  ];
  test.each(bad)('rechaza %s', (_name, patch) => {
    expect(ok({ ...log(), ...patch })).toBe(false);
  });

  test('el id de la ruta es un uuid', () => {
    expect(cardioIdSchema.safeParse(uuid(1)).success).toBe(true);
    expect(cardioIdSchema.safeParse('1').success).toBe(false);
  });
});

describe('rutas /api/cardio sin entorno de Neon', () => {
  const post = async (body: unknown) => {
    const { POST } = await import('../app/api/cardio/route');
    return POST(new Request('http://localhost/api/cardio', { method: 'POST', body: JSON.stringify(body) }));
  };
  const remove = async (id: string) => {
    const { DELETE } = await import('../app/api/cardio/[id]/route');
    return DELETE(new Request('http://localhost'), { params: Promise.resolve({ id }) });
  };

  test('cuerpo o id malos: 400 antes de tocar la base', async () => {
    for (const res of [await post({ ...log(), minutes: 0 }), await post(null), await remove('1')]) {
      expect(res.status).toBe(400);
      expect(await res.json()).toEqual({ error: 'invalid_input' });
    }
  });

  test('sin entorno: 500 server_error genérico', async () => {
    const { GET } = await import('../app/api/cardio/route');
    for (const res of [await GET(), await post(log()), await remove(uuid(1))]) {
      expect(res.status).toBe(500);
      expect(await res.json()).toEqual({ error: 'server_error' });
    }
  });
});

test('la migración 0017 solo agrega effort', () => {
  const sql = readFileSync(new URL('../db/migrations/0017_cardio_effort.sql', import.meta.url), 'utf8');
  expect(sql.replace(/--.*$/gm, '').trim()).toBe(
    "alter table public.cardio_logs add column effort text check (effort in ('easy','medium','hard'));",
  );
});
