import { describe, expect, test } from 'vitest';
import { shoppingPlan } from '../lib/market/basket';
import { costText, recipeCost } from '../lib/market/cost';
import { GOOD_BY_FOOD, GOODS } from '../lib/market/goods';
import type { Need, Offer, ShopPrefs, StoreId } from '../lib/market/types';

const TODAY = '2026-12-31';
const slugOf = (good: string) => Object.keys(GOODS.find(({ id }) => id === good)!.foods)[0];
const [first, second] = GOODS.filter(({ search }) => search);
const offer = (good: string, over: Partial<Offer> = {}): Offer => ({
  good,
  store: 'walmart',
  label: 'x',
  grams: 1000,
  loose: true,
  price: 100,
  seenOn: '2026-12-28',
  source: 'local',
  ...over,
});
const item = (good: string, grams: number) => ({ slug: slugOf(good), name: good, grams });
const all: StoreId[] = ['walmart', 'soriana', 'chedraui'];
const prefs = (over: Partial<ShopPrefs> = {}): ShopPrefs => ({ stores: all, maxStops: 1, minSaving: 0, city: null, ...over });
/** Lo que recomienda la lista del súper. */
const shop = (needs: Need[], offers: Offer[]) => shoppingPlan(needs, offers, prefs(), TODAY).best;
/** Una semana sin nada: lo que el menú pide y la lista no trae. */
const NONE = { stores: [], choices: [] };

describe('lo que cuesta una receta', () => {
  test('cada ingrediente cuesta lo que se compra de él, no lo que se sirve', () => {
    const { items, total } = recipeCost([item(first.id, 200)], NONE, [offer(first.id)], all, TODAY);
    const bought = 200 * GOOD_BY_FOOD.get(slugOf(first.id))!.foods[slugOf(first.id)];
    expect(items[0].grams).toBeCloseTo(bought);
    expect(total).toBeCloseTo(bought / 10);
  });

  test('de un paquete solo cuenta la parte que usa, y el paquete se elige para la semana', () => {
    const small = offer(first.id, { grams: 250, loose: false, price: 40 });
    const big = offer(first.id, { grams: 1000, loose: false, price: 90, store: 'soriana' });
    const once = recipeCost([item(first.id, 100)], NONE, [small, big], all, TODAY);
    const week = recipeCost([item(first.id, 100)], shop([{ good: first.id, grams: 900 }], [small, big]), [small, big], all, TODAY);
    expect(once.items[0].offer).toBe(small);
    expect(week.items[0].offer).toBe(big);
    expect(week.total).toBeLessThan(once.total);
  });

  test('dice la tienda a la que manda la lista del súper, aunque otra venda más barato algo suelto', () => {
    const offers = [
      offer(first.id, { price: 100 }),
      offer(second.id, { price: 100 }),
      offer(first.id, { price: 90, store: 'soriana' }),
      offer(second.id, { price: 200, store: 'soriana' }),
    ];
    const week = [first.id, second.id].map((good) => ({ good, grams: 1000 }));
    const { items } = recipeCost([item(first.id, 100)], shop(week, offers), offers, all, TODAY);
    expect(items[0].offer).toBe(offers[0]);
  });

  test('lo que no está en la compra de la semana se busca primero donde ya va', () => {
    const offers = [offer(first.id), offer(second.id, { price: 50 }), offer(second.id, { price: 40, store: 'soriana' })];
    const week = shop([{ good: first.id, grams: 1000 }], offers);
    expect(recipeCost([item(second.id, 100)], week, offers, all, TODAY).items[0].offer).toBe(offers[1]);
  });

  test('lo que nadie da su precio se dice y no se cuenta como gratis', () => {
    const cost = recipeCost([item(first.id, 100), item(second.id, 100)], NONE, [offer(first.id)], all, TODAY);
    expect(cost.missing).toEqual([second.id]);
    expect(cost.items[1].cost).toBeNull();
    expect(cost.total).toBeGreaterThan(0);
  });

  test('solo cuentan sus tiendas, y lo que anotó manda', () => {
    const away = offer(first.id, { store: 'sams', price: 10 });
    const mine = offer(first.id, { price: 130, source: 'mine', seenOn: '2026-12-20' });
    const { items } = recipeCost([item(first.id, 100)], NONE, [away, offer(first.id), mine], all, TODAY);
    expect(items[0].offer).toBe(mine);
  });

  test('en pesos enteros', () => {
    expect([0.4, 37.6, 1204].map(costText)).toEqual(['menos de $1', '$38', '$1,204']);
  });
});
