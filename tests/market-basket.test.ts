import * as fc from 'fast-check';
import { describe, expect, test } from 'vitest';
import { basketFor, bulkTips, choose, savingAgainst, shoppingPlan, usedCost } from '../lib/market/basket';
import { amountText, needsFor } from '../lib/market/needs';
import {
  STORE_ORDER,
  type Basket,
  type Need,
  type Offer,
  type ShopPrefs,
  type StoreId,
} from '../lib/market/types';
import type { DayMenu } from '../lib/nutriplan/types';

const TODAY = '2026-12-24';

const offer = (over: Partial<Offer> = {}): Offer => ({
  good: 'arroz',
  store: 'walmart',
  label: 'prueba',
  grams: 1000,
  loose: false,
  price: 30,
  seenOn: '2026-12-20',
  source: 'local',
  ...over,
});
const need = (good = 'arroz', grams = 1000): Need => ({ good, grams });
const prefs = (over: Partial<ShopPrefs> = {}): ShopPrefs => ({
  stores: ['walmart', 'soriana', 'chedraui'],
  maxStops: 2,
  minSaving: 100,
  city: null,
  ...over,
});
const menu = (...items: [slug: string, grams: number][]): DayMenu =>
  ({ meals: [{ items: items.map(([slug, grams]) => ({ slug, grams })) }] }) as unknown as DayMenu;

describe('lo que hay que comprar', () => {
  test('suma los menús, junta lo que se compra igual y respeta el orden', () => {
    const needs = needsFor([
      menu(['arroz-blanco-cocido', 100], ['pollo-pechuga-sin-piel-asada', 100]),
      menu(['pollo-pechuga-sin-piel-cocida', 100]),
    ]);
    expect(needs).toEqual([need('pechuga', 270), need('arroz', 36)]);
  });

  test('un alimento sin producto es un error', () => {
    expect(() => needsFor([menu(['no-existe', 10])])).toThrow('no-existe');
  });

  test.each([
    ['huevo', 871, '18 huevos'],
    ['huevo', 50, '1 huevo'],
    ['espinaca', 100, '1 manojo'],
    ['arroz', 1, '50 g'],
    ['arroz', 601, '650 g'],
    ['arroz', 650, '650 g'],
    ['arroz', 980, '1 kg'],
    ['arroz', 1101, '1.2 kg'],
  ])('%s, %i g: «%s»', (good, grams, text) => {
    expect(amountText(need(good, grams))).toBe(text);
  });
});

describe('qué oferta conviene', () => {
  const pick = (needed: Need, offers: Offer[]) => choose(needed, offers, STORE_ORDER, TODAY);

  test('a granel se paga lo exacto; empacado, paquetes enteros', () => {
    expect(pick(need('arroz', 500), [offer({ loose: true })])).toMatchObject({
      packs: 1,
      cost: 15,
    });
    expect(pick(need('arroz', 1500), [offer()])).toMatchObject({ packs: 2, cost: 60 });
    expect(pick(need('arroz', 1020), [offer()])).toMatchObject({ packs: 1, cost: 30 });
  });

  test('el paquete grande gana solo si en total cuesta menos', () => {
    // 225 g de tostadas: dos cajas de 216 g costaban $90 y una de 240 g, $44.
    const box = offer({ good: 'tostada', grams: 216, price: 45 });
    const bigger = offer({ good: 'tostada', grams: 240, price: 44 });
    expect(pick(need('tostada', 225), [box, bigger])).toMatchObject({ offer: bigger, packs: 1, cost: 44 });
    const sack = offer({ good: 'tostada', grams: 2000, price: 150 });
    expect(pick(need('tostada', 200), [box, sack])?.offer).toBe(box);
  });

  test('lo anotado por peso se cobra por el peso real, no como si fuera 1 kg', () => {
    const tray = offer({ store: 'sams', good: 'pechuga', grams: 2300, price: 300, loose: true, source: 'mine' });
    expect(pick(need('pechuga', 1000), [tray])?.cost).toBe(130.43);
    const half = offer({ good: 'pechuga', grams: 500, price: 30, loose: true, source: 'mine' });
    expect(pick(need('pechuga', 1000), [half])?.cost).toBe(60);
  });

  test('de la misma presentación manda el último precio anotado, suba o baje', () => {
    const mine = (price: number, seenOn: string, over: Partial<Offer> = {}) =>
      offer({ source: 'mine', price, seenOn, ...over });
    const slip = mine(6, '2026-12-01');
    const today = mine(60, '2026-12-24');
    expect(pick(need(), [today, slip])?.offer).toBe(today);
    expect(pick(need(), [slip, today])?.offer).toBe(today);
    // Del mismo día vale el que va primero, que es el último que se guardó.
    const fixed = mine(58, '2026-12-24');
    expect(pick(need(), [fixed, today])?.offer).toBe(fixed);
    // A granel es una sola presentación, aunque cambie el peso con que se anotó.
    const kilo = mine(100, '2026-12-01', { loose: true });
    const tray = mine(300, '2026-12-20', { loose: true, grams: 2000 });
    expect(pick(need(), [kilo, tray])?.offer).toBe(tray);
    // Una charola nunca pesa igual que la anterior, y sigue siendo la misma compra.
    const before = mine(300, '2026-11-01', { good: 'pechuga', grams: 2300 });
    const after = mine(340, '2026-12-24', { good: 'pechuga', grams: 2100 });
    expect(pick(need('pechuga'), [before, after])?.offer).toBe(after);
    // Otro tamaño es otra presentación y sigue contando.
    const small = mine(20, '2026-12-01', { grams: 500 });
    expect(pick(need('arroz', 500), [today, small])?.offer).toBe(small);
  });

  test('lo anotado manda 60 días; después cede ante otro precio', () => {
    const other = offer({ price: 10 });
    const fresh = offer({ source: 'mine', price: 50, seenOn: '2026-10-25' });
    const old = offer({ source: 'mine', price: 5, seenOn: '2026-10-24' });
    expect(pick(need(), [other, fresh])?.offer).toBe(fresh);
    expect(pick(need(), [other, old])?.offer).toBe(other);
    expect(pick(need(), [old])?.offer).toBe(old);
  });

  test('empate a centavos: menor precio por kilo y luego el orden de las tiendas', () => {
    const small = offer({ grams: 1000 });
    const larger = offer({ grams: 1100, store: 'soriana' });
    expect(pick(need(), [small, larger])?.offer).toBe(larger);
    const twin = offer({ store: 'aurrera' });
    expect(pick(need(), [twin, small])?.offer).toBe(small);
  });

  test('sin precio en esas tiendas no hay compra', () => {
    expect(choose(need(), [offer()], ['soriana'], TODAY)).toBeNull();
  });
});

describe('plan de compra', () => {
  const needs = [need('arroz'), need('avena'), need('lenteja')];
  const offers = [
    offer({ price: 100 }),
    offer({ good: 'avena', price: 300, source: 'estimate' }),
    offer({ store: 'soriana', price: 300 }),
    offer({ store: 'soriana', good: 'avena', price: 150 }),
  ];

  test('la segunda parada entra solo si ahorra lo pedido', () => {
    const one = shoppingPlan(needs, offers, prefs({ minSaving: 151 }), TODAY);
    expect(one.best).toMatchObject({ stores: ['walmart'], total: 400, estimated: 0.75 });
    expect(one.saving).toBe(0);
    const two = shoppingPlan(needs, offers, prefs({ minSaving: 150 }), TODAY);
    expect(two.best).toMatchObject({ stores: ['walmart', 'soriana'], total: 250 });
    expect(two.saving).toBe(150);
    expect(two.best.missing).toEqual([need('lenteja')]);
    expect(two.single.map((b) => b.total)).toEqual([400, 450]);
  });

  const four = ['arroz', 'avena', 'lenteja', 'garbanzo'].map((good) => need(good));
  const at = (store: StoreId, prices: Record<string, number>) =>
    Object.entries(prices).map(([good, price]) => offer({ store, good, price }));

  test('una tienda de la que se sabe un solo precio no gana', () => {
    const known = [
      ...at('walmart', { arroz: 30, avena: 40, lenteja: 50 }),
      ...at('sams', { arroz: 25 }),
    ];
    const only = prefs({ stores: ['walmart', 'sams'], minSaving: 6 });
    const one = shoppingPlan(four.slice(0, 3), known, only, TODAY);
    expect(one.best).toMatchObject({ stores: ['walmart'], total: 120 });
    expect(one.single.map((b) => b.stores)).toEqual([['walmart'], ['sams']]);
    const two = shoppingPlan(four.slice(0, 3), known, { ...only, minSaving: 5 }, TODAY);
    expect(two.best).toMatchObject({ stores: ['walmart', 'sams'], total: 115 });
    expect(two.saving).toBe(5);
  });

  test('que falte un producto barato no obliga a otra parada', () => {
    const known = [
      ...at('walmart', { arroz: 100, avena: 100, garbanzo: 100 }),
      ...at('soriana', { arroz: 150, avena: 150, garbanzo: 150, lenteja: 20 }),
    ];
    const plan = shoppingPlan(four, known, prefs(), TODAY);
    expect(plan.best).toMatchObject({ stores: ['walmart'], total: 300 });
    expect(plan.best.missing).toEqual([need('lenteja')]);
  });

  test('el ahorro no cuenta lo que solo tiene precio en la otra parada', () => {
    const known = [
      ...at('walmart', { arroz: 100, avena: 100, garbanzo: 100 }),
      ...at('soriana', { arroz: 40, avena: 150, garbanzo: 150, lenteja: 20 }),
      ...at('chedraui', { lenteja: 40 }),
    ];
    const plan = shoppingPlan(four, known, prefs({ minSaving: 60 }), TODAY);
    expect(plan.best).toMatchObject({ stores: ['walmart', 'soriana'], total: 260, missing: [] });
    // La lenteja, que Walmart no publica, no se presume como ahorro: serían 80.
    expect(plan.saving).toBe(60);
    expect(savingAgainst(plan.single[0], plan.best)).toBe(60);
    expect(shoppingPlan(four, known, prefs({ minSaving: 61 }), TODAY).best.stores).toEqual(['walmart']);
  });

  test('un ahorro que es solo producto que sobra no justifica otra parada', () => {
    // La bolsa de chía cuesta $50 más, pero dura cinco semanas: esta semana son $10.
    const known = [
      ...at('walmart', { arroz: 100 }),
      ...at('soriana', { arroz: 40 }),
      offer({ store: 'walmart', good: 'chia', grams: 500, price: 62 }),
      offer({ store: 'soriana', good: 'chia', grams: 1000, price: 120, loose: true }),
    ];
    const list = [need('arroz'), need('chia', 100)];
    const two = prefs({ stores: ['walmart', 'soriana'] });
    const alone = shoppingPlan(list, known, { ...two, minSaving: 80 }, TODAY);
    expect(alone.single[0]).toMatchObject({ stores: ['soriana'], total: 52 });
    const reversed = [...at('walmart', { arroz: 40, avena: 40 }), ...known.slice(2)];
    const plan = shoppingPlan([...list, need('avena')], reversed, { ...two, minSaving: 40 }, TODAY);
    // En caja serían $50 menos, pero de lo que se usa, nada: se queda en una.
    expect(plan.best.stores).toEqual(['walmart']);
    expect(plan.saving).toBe(0);
  });

  test('sin ahorro no se agrega otra parada, ni con mínimo cero', () => {
    const same = [...at('walmart', { arroz: 50, avena: 50 }), ...at('soriana', { arroz: 50, avena: 50 })];
    const plan = shoppingPlan(needs, same, prefs({ minSaving: 0 }), TODAY);
    expect(plan.best.stores).toEqual(['walmart']);
    expect(plan.saving).toBe(0);
  });

  test('la base es la tienda que cubre casi todo, no la barata donde falta la leche', () => {
    const goods = ['arroz', 'avena', 'lenteja', 'garbanzo', 'huevo', 'leche', 'jitomate', 'papa', 'limon', 'pera'];
    const list = goods.map((good) => need(good));
    const known = [
      ...at('walmart', Object.fromEntries(goods.map((good) => [good, 50]))),
      ...at('mercado', Object.fromEntries(goods.slice(0, 8).map((good) => [good, 30]))),
    ];
    const both = prefs({ stores: ['walmart', 'mercado'] });
    const plan = shoppingPlan(list, known, both, TODAY);
    expect(plan.single[0].stores).toEqual(['walmart']);
    expect(plan.best).toMatchObject({ stores: ['walmart', 'mercado'], missing: [] });
    expect(plan.saving).toBe(160);
    // Si no ahorra lo pedido, se queda en la que lo tiene todo.
    const alone = shoppingPlan(list, known, { ...both, minSaving: 161 }, TODAY);
    expect(alone.best).toMatchObject({ stores: ['walmart'], missing: [] });
  });

  test('si ninguna llega a la cobertura, compite la que más tiene', () => {
    const known = [
      ...at('walmart', { arroz: 10 }),
      ...at('soriana', { avena: 100, lenteja: 100, pasta: 100 }),
      ...at('chedraui', { garbanzo: 5, arroz: 10 }),
    ];
    const five = [...four, need('pasta')];
    const plan = shoppingPlan(five, known, prefs({ maxStops: 1 }), TODAY);
    expect(plan.best.stores).toEqual(['soriana']);
    expect(plan.single.map((b) => b.stores[0])).toEqual(['soriana', 'chedraui', 'walmart']);
  });

  test.each([
    ['sin necesidades', [], offers, prefs()],
    ['sin tiendas', needs, offers, prefs({ stores: [] })],
    ['sin ofertas', needs, [], prefs()],
  ] as const)('%s no truena', (_, n, o, p) => {
    const plan = shoppingPlan([...n], [...o], p, TODAY);
    expect(plan).toMatchObject({ single: [], saving: 0 });
    expect(plan.best).toEqual({
      stores: [],
      choices: [],
      missing: [...n],
      total: 0,
      estimated: 0,
    });
  });

  test('sugiere el paquete grande que dura y sale 15 % más barato por kilo', () => {
    const base = offer({ price: 40 });
    const sack = offer({ grams: 4000, price: 120 });
    const barely = offer({ grams: 2000, price: 70, store: 'soriana' });
    expect(bulkTips([need()], [base, sack, barely], prefs(), TODAY)).toEqual([
      { need: need(), offer: sack, weeks: 4, savesPerKg: 10 },
    ]);
  });

  test('no sugiere lo que dura menos de dos semanas ni lo que ahorra unos pesos', () => {
    const base = offer({ price: 40 });
    const short = offer({ grams: 1900, price: 38 });
    const cents = offer({ grams: 2000, price: 61 });
    expect(bulkTips([need()], [base, short, cents], prefs(), TODAY)).toEqual([]);
    const small = offer({ good: 'avena', grams: 100, price: 10 });
    const jar = offer({ good: 'avena', grams: 400, price: 25 });
    expect(bulkTips([need('avena', 100)], [small, jar], prefs(), TODAY)).toEqual([]);
  });
});

describe('reglas con casos inventados', () => {
  const stores = fc.constantFrom<StoreId>(...STORE_ORDER);
  const goods = ['arroz', 'huevo', 'jitomate', 'pechuga', 'avena'];
  const offersArb = fc.array(
    fc.record<Offer>({
      good: fc.constantFrom(...goods),
      store: stores,
      label: fc.constant('prueba'),
      grams: fc.constantFrom(250, 500, 900, 1000, 5000),
      loose: fc.boolean(),
      price: fc.integer({ min: 1, max: 500 }),
      seenOn: fc.constantFrom('2026-12-20', '2026-11-01', '2026-06-01'),
      source: fc.constantFrom<Offer['source']>('estimate', 'local', 'mine'),
    }),
    { maxLength: 30 },
  );
  const needsArb = fc.uniqueArray(
    fc.record({ good: fc.constantFrom(...goods), grams: fc.integer({ min: 1, max: 4000 }) }),
    { selector: (n) => n.good },
  );
  const prefsArb = fc.record<ShopPrefs>({
    stores: fc.uniqueArray(stores),
    maxStops: fc.constantFrom<1 | 2 | 3>(1, 2, 3),
    minSaving: fc.integer({ min: 0, max: 200 }),
    city: fc.constant(null),
  });
  const check = (rule: (n: Need[], o: Offer[], p: ShopPrefs) => void) =>
    fc.assert(
      fc.asyncProperty(needsArb, offersArb, prefsArb, async (n, o, p) => rule(n, o, p)),
      { numRuns: 300 },
    );
  /** El total comparable, calculado aparte: lo que falta, al precio más caro permitido. */
  const comparable = (basket: Basket, o: Offer[], p: ShopPrefs) =>
    basket.total +
    basket.missing.reduce(
      (a, n) => a + Math.max(0, ...p.stores.map((s) => choose(n, o, [s], TODAY)?.cost ?? 0)),
      0,
    );

  test('el total es la suma de los costos y cada compra cubre lo que falta', () =>
    check((n, o, p) => {
      const plan = shoppingPlan(n, o, p, TODAY);
      for (const basket of [...plan.single, plan.best]) {
        const costs = basket.choices.reduce((a, c) => a + c.cost, 0);
        expect(basket.total).toBeCloseTo(costs, 2);
        expect(basket.choices.length + basket.missing.length).toBe(n.length);
        for (const { offer: o2, packs, need: n2 } of basket.choices) {
          if (!o2.loose) expect(packs * o2.grams).toBeGreaterThanOrEqual(n2.grams * 0.98 - 1e-6);
        }
      }
    }));

  test('la recomendada respeta las paradas, no sale más cara y cada extra ahorra', () =>
    check((n, o, p) => {
      const { single, best, saving } = shoppingPlan(n, o, p, TODAY);
      expect(best.stores.length).toBeLessThanOrEqual(p.maxStops);
      expect(saving).toBeGreaterThanOrEqual(0);
      if (single.length === 0) return;
      // Ni contando lo que falta al precio más caro sale peor que una sola parada.
      expect(comparable(best, o, p)).toBeLessThanOrEqual(comparable(single[0], o, p) + 0.005);
      // Lo que se anuncia se puede comprobar: solo productos con precio en las dos.
      const both = single[0].choices.flatMap((a) => {
        const b = best.choices.find((c) => c.need.good === a.need.good);
        return b ? [a.cost - b.cost] : [];
      });
      expect(saving).toBeCloseTo(both.reduce((a, b) => a + b, 0), 2);
      const extra = best.stores.length - 1;
      expect(saving).toBeGreaterThanOrEqual(extra * p.minSaving - 0.005);
      if (extra > 0) expect(saving).toBeGreaterThan(0);
    }));

  test('si se queda en una parada, sumarle otra tienda no ahorraba lo pedido', () =>
    check((n, o, p) => {
      const { single, best } = shoppingPlan(n, o, p, TODAY);
      if (p.maxStops === 1 || single.length === 0 || best !== single[0]) return;
      for (const store of p.stores) {
        const both = basketFor(n, o, [...best.stores, store], TODAY);
        const saves = Math.min(savingAgainst(best, both), savingAgainst(best, both, usedCost));
        expect(saves <= 0 || saves < p.minSaving, `${store}: ${saves}`).toBe(true);
      }
    }));

  test('quitar una tienda nunca abarata', () =>
    check((n, o, p) => {
      for (const gone of p.stores) {
        const fewer = p.stores.filter((s) => s !== gone);
        for (const item of n) {
          const without = choose(item, o, fewer, TODAY);
          if (without) {
            const all = choose(item, o, p.stores, TODAY)!;
            expect(without.cost).toBeGreaterThanOrEqual(all.cost);
          }
        }
      }
    }));

  test('la recomendada tiene 70 % de lo cubrible cuando alguna parada llega', () =>
    check((n, o, p) => {
      const { single, best } = shoppingPlan(n, o, p, TODAY);
      const coverable = n.filter((item) => choose(item, o, p.stores, TODAY)).length;
      if (single.some((b) => b.choices.length >= coverable * 0.7)) {
        expect(best.choices.length).toBeGreaterThanOrEqual(coverable * 0.7);
      }
    }));

  test('si todas las tiendas tienen todo, quitar una no abarata la mejor de una parada', () =>
    fc.assert(
      fc.asyncProperty(
        needsArb,
        fc.array(fc.integer({ min: 1, max: 500 }), { minLength: 15, maxLength: 15 }),
        async (n, prices) => {
          const used: StoreId[] = ['walmart', 'soriana', 'chedraui'];
          const full = used.flatMap((store, s) =>
            goods.map((good, g) => offer({ good, store, price: prices[s * goods.length + g] })),
          );
          const cheapest = (list: StoreId[]) =>
            shoppingPlan(n, full, prefs({ stores: list }), TODAY).single[0]?.total ?? 0;
          for (const gone of used) {
            expect(cheapest(used.filter((s) => s !== gone))).toBeGreaterThanOrEqual(cheapest(used));
          }
        },
      ),
      { numRuns: 200 },
    ));

  test('mismo dato, mismo resultado; no muta la entrada ni produce NaN', () =>
    check((n, o, p) => {
      const before = JSON.stringify([n, o, p]);
      const run = () => ({
        plan: shoppingPlan(n, o, p, TODAY),
        tips: bulkTips(n, o, p, TODAY),
        all: basketFor(n, o, p.stores, TODAY),
      });
      const first = run();
      expect(run()).toEqual(first);
      expect(JSON.stringify([n, o, p])).toBe(before);
      // JSON escribe NaN e Infinity como null, y aquí nada más puede ser nulo.
      expect(JSON.stringify(first)).not.toContain('null');
      expect(first.tips.length).toBeLessThanOrEqual(3);
    }));
});
