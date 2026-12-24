/** Lista del súper: validación y store contra una base falsa. */
import { describe, expect, test } from 'vitest';
import {
  addPrice,
  DEFAULT_PREFS,
  deletePrice,
  getShopping,
  savePrefs,
} from '../lib/market/store';
import {
  shopPriceDeleteSchema,
  shopPrefsSchema,
  shopPriceSchema,
} from '../lib/validation/market';
import { addDays, toLocalDate } from '../lib/stats/calendar';
import { fakeDb, type Row } from './fake-db';

const USER = '11111111-1111-4111-8111-111111111111';
const OTHER = '22222222-2222-4222-8222-222222222222';
const CLIENT_ID = '33333333-3333-4333-8333-333333333333';
const NOW = new Date('2026-12-24T18:00:00Z');

function db(seed: Record<string, Row[]> = {}) {
  const fake = fakeDb(seed, USER);
  return {
    client: fake.client as unknown as Parameters<typeof getShopping>[0],
    tables: fake.tables,
  };
}

const input = {
  clientId: CLIENT_ID,
  store: 'sams' as const,
  good: 'huevo',
  label: 'Paquete c/30',
  grams: 1500,
  loose: false,
  price: 89.9,
  seenOn: '2026-12-20',
};

const priceRow = (id: string, seen_on: string, patch: Row = {}): Row => ({
  id,
  user_id: USER,
  store: 'walmart',
  good: 'arroz',
  label: '',
  grams: 900,
  loose: false,
  price: 25.5,
  seen_on,
  created_at: `${seen_on}T12:00:00Z`,
  ...patch,
});

describe('validación', () => {
  const prefs = (patch: object) => shopPrefsSchema.safeParse({ ...DEFAULT_PREFS, ...patch }).success;
  const price = (patch: object) => shopPriceSchema.safeParse({ ...input, ...patch }).success;

  test('preferencias: tiendas sin repetir, paradas, ahorro y ciudad', () => {
    expect(prefs({})).toBe(true);
    expect(prefs({ stores: ['mercado'], maxStops: 3, minSaving: 0, city: '0901' })).toBe(true);
    expect(prefs({ stores: [] })).toBe(false);
    expect(prefs({ stores: ['sams', 'sams'] })).toBe(false);
    expect(prefs({ stores: ['oxxo'] })).toBe(false);
    expect(prefs({ maxStops: 4 })).toBe(false);
    expect(prefs({ minSaving: 10.5 })).toBe(false);
    expect(prefs({ minSaving: 2001 })).toBe(false);
    expect(prefs({ city: '901' })).toBe(false);
  });

  test('precio: producto conocido, centavos, límites y fecha no futura', () => {
    expect(price({})).toBe(true);
    expect([price({ price: 19.99 }), price({ price: 0.07 })]).toEqual([true, true]);
    expect(price({ price: 1.005 })).toBe(false);
    expect(price({ price: 0 })).toBe(false);
    expect(price({ price: 20001 })).toBe(false);
    expect(price({ grams: 50001 })).toBe(false);
    expect(price({ good: 'no-existe' })).toBe(false);
    expect(price({ clientId: 'x' })).toBe(false);
    expect(price({ label: 'a'.repeat(81) })).toBe(false);
    expect(price({ seenOn: '2026-02-30' })).toBe(false);
    const today = toLocalDate(new Date());
    expect([price({ seenOn: today }), price({ seenOn: addDays(today, 1) })]).toEqual([true, false]);
    expect(shopPriceSchema.parse({ ...input, label: '  Bolsa  ' }).label).toBe('Bolsa');
    expect(shopPriceDeleteSchema.safeParse({ id: 'x' }).success).toBe(false);
  });
});

describe('leer', () => {
  test('sin nada guardado, o con preferencias que ya no validan, las de fábrica', async () => {
    expect(await getShopping(db().client, USER, NOW)).toEqual({
      prefs: DEFAULT_PREFS,
      prices: [],
    });
    expect(DEFAULT_PREFS.stores).toHaveLength(6);
    const old = db({ shop_prefs: [{ user_id: USER, prefs: { stores: ['oxxo'] } }] });
    expect((await getShopping(old.client, USER, NOW)).prefs).toEqual(DEFAULT_PREFS);
  });

  test('solo lo propio de 180 días, del más nuevo al más viejo', async () => {
    const limit = addDays(toLocalDate(NOW), -180);
    const { client } = db({
      shop_prices: [
        priceRow('viejo', addDays(limit, -1)),
        priceRow('borde', limit),
        priceRow('nuevo', '2026-12-20'),
        priceRow('despues', '2026-12-20', { created_at: '2026-12-20T13:00:00Z' }),
        priceRow('ajeno', '2026-12-21', { user_id: OTHER }),
      ],
    });
    const { prices } = await getShopping(client, USER, NOW);
    expect(prices.map((p) => p.id)).toEqual(['despues', 'nuevo', 'borde']);
    expect(prices[0]).toMatchObject({ source: 'mine', seenOn: '2026-12-20', price: 25.5 });
  });

  test('máximo 500', async () => {
    const { client } = db({
      shop_prices: Array.from({ length: 501 }, (_, i) => priceRow(`p${i}`, '2026-12-01')),
    });
    expect((await getShopping(client, USER, NOW)).prices).toHaveLength(500);
  });
});

describe('guardar y borrar', () => {
  test('guardar preferencias dos veces deja una fila', async () => {
    const { client, tables } = db();
    const prefs = { ...DEFAULT_PREFS, maxStops: 1 as const };
    await savePrefs(client, USER, DEFAULT_PREFS);
    expect(await savePrefs(client, USER, prefs)).toEqual(prefs);
    expect(tables.shop_prefs).toHaveLength(1);
    expect((await getShopping(client, USER, NOW)).prefs).toEqual(prefs);
  });

  test('reintentar con el mismo clientId no duplica y devuelve el mismo', async () => {
    const { client, tables } = db();
    const first = await addPrice(client, USER, input);
    const again = await addPrice(client, USER, { ...input, price: 99 });
    expect(again).toEqual(first);
    expect(first).toMatchObject({ good: 'huevo', price: 89.9, source: 'mine' });
    expect(tables.shop_prices).toHaveLength(1);
    expect(tables.shop_prices[0]).toMatchObject({ user_id: USER, client_id: CLIENT_ID });
  });

  test('borra lo propio; lo ajeno o inexistente es 404', async () => {
    const { client, tables } = db({
      shop_prices: [priceRow('mio', '2026-12-20'), priceRow('ajeno', '2026-12-20', { user_id: OTHER })],
    });
    await expect(deletePrice(client, USER, 'ajeno')).rejects.toMatchObject({ status: 404 });
    await deletePrice(client, USER, 'mio');
    expect(tables.shop_prices.map((p) => p.id)).toEqual(['ajeno']);
    await expect(deletePrice(client, USER, 'mio')).rejects.toMatchObject({ status: 404 });
  });
});
