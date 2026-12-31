/** La porción que suele anotar: la mediana de lo de los últimos 30 días, y cómo la entrega la API. */
import { beforeEach, describe, expect, test, vi } from 'vitest';
import { usualServings } from '../lib/foods/store';
import { localDate } from '../lib/nutrition/store';
import { fakeDb, type Row } from './fake-db';

const server = vi.hoisted(() => ({ client: null as unknown }));
vi.mock('../lib/db/server', () => ({ getServerClient: () => server.client }));

const log = (food_id: string, servings: number, deleted_at: string | null = null) => ({ food_id, servings, deleted_at });

describe('usualServings', () => {
  test('con 2 registros no hay costumbre; con 3, la mediana', () => {
    expect(usualServings([log('a', 1), log('a', 2)])).toEqual({});
    expect(usualServings([log('a', 3), log('a', 1), log('a', 1.5)])).toEqual({ a: 1.5 });
  });

  test('con número par, el promedio de los dos de en medio, a 2 decimales', () => {
    expect(usualServings([log('a', 9), log('a', 1), log('a', 1.25), log('a', 1.5)])).toEqual({ a: 1.38 });
  });

  test('los borrados no cuentan', () => {
    expect(usualServings([log('a', 1), log('a', 1), log('a', 5, '2026-12-01T00:00:00Z')])).toEqual({});
  });

  test('cada alimento por su lado, aunque la base mande texto', () => {
    const logs = [log('a', 1), log('b', 2), log('a', 1), log('b', 2), log('a', 4), log('b', '2.50' as unknown as number), log('c', 1)];
    expect(usualServings(logs)).toEqual({ a: 1, b: 2 });
  });
});

describe('GET /api/foods', () => {
  const USER = 'usuario-manuel';
  const food = (id: string, extra: Row = {}) => ({ id, user_id: null, name: id, hidden_at: null, ...extra });
  const eaten = (food_id: string, servings: number, extra: Row = {}) => ({
    food_id, servings, user_id: USER, log_date: localDate(), deleted_at: null, ...extra,
  });

  beforeEach(() => {
    const db = fakeDb(
      {
        foods: [food('arroz'), food('pollo'), food('oculto', { hidden_at: '2026-01-01T00:00:00Z' })],
        food_logs: [
          eaten('arroz', 1), eaten('arroz', 2), eaten('arroz', 2),
          eaten('pollo', 1), eaten('pollo', 1), eaten('pollo', 1, { user_id: 'otro' }),
          eaten('oculto', 1), eaten('oculto', 1), eaten('oculto', 1),
        ],
      },
      USER,
    ).client as unknown as { from: (table: string) => Record<string, unknown>; auth: unknown };
    // La base falsa no sabe de `or`: aquí todos los alimentos son de la semilla.
    server.client = { auth: db.auth, from: (table: string) => Object.assign(db.from(table), { or() { return this; } }) };
  });

  test('entrega lo que suele anotar, solo de alimentos visibles', async () => {
    const { GET } = await import('../app/api/foods/route');
    const body = await (await GET(new Request('http://localhost/api/foods'))).json();
    expect(body.usual).toEqual({ arroz: 2 });
    expect(body.recentIds).toEqual(['arroz', 'pollo']);
  });
});
