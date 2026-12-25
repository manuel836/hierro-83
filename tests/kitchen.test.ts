/**
 * Cocina del domingo: que no falte ni sobre comida, que nada se quede en el refri de más, y que el
 * orden se pueda hacer con dos manos y cuatro hornillas.
 */
import * as fc from 'fast-check';
import { describe, expect, test } from 'vitest';
import { COOKS, SAME_DAY } from '../lib/kitchen/cook';
import { cookFewer } from '../lib/kitchen/fewer';
import { placeJobs, type Job } from '../lib/kitchen/order';
import { isCooked, loadKitchen, NO_KITCHEN, saveKitchen, stillCooking, type KitchenState } from '../lib/kitchen/phone';
import { planKitchen } from '../lib/kitchen/plan';
import { containersText, cookingDay, dayName, duration, listText, nextSunday, spanText, thawText } from '../lib/kitchen/text';
import type { Box, Kitchen } from '../lib/kitchen/types';
import { againId, repeatState, restOfWeek } from '../lib/kitchen/week';
import { GOOD_BY_FOOD } from '../lib/market/goods';
import { needsFor } from '../lib/market/needs';
import { weekContexts, weekMenus } from '../lib/market/week';
import { DISHES } from '../lib/nutriplan/dishes';
import { buildDayMenu, measureOf } from '../lib/nutriplan/menu';
import { addSwap, loadDay, saveDay, type DayStorage } from '../lib/nutriplan/menu-day';
import { buildNutriPlan } from '../lib/nutriplan/plan';
import { POOL, POOL_BY_SLUG } from '../lib/nutriplan/pool';
import type { DayMenu, MenuMeal, NutriAnswers, SlotId } from '../lib/nutriplan/types';
import { addDays, daysBetween } from '../lib/stats/calendar';
import { profile } from './nutriplan-profiles';

/** Un domingo. */
const DAY = '2026-12-27';
const PLAIN = { pressure: false, oven: false };
const NOTHING = { kcal: 0, proteinG: 0, carbsG: 0, fatG: 0 };

const meal = (slot: SlotId, foods: Record<string, number>): MenuMeal => ({
  slot,
  meal: slot === 'cena' ? 'cena' : 'comida',
  label: { desayuno: 'Desayuno', comida: 'Comida', cena: 'Cena' }[slot as string] ?? slot,
  dishId: 'prueba',
  title: Object.keys(foods)[0],
  items: Object.entries(foods).map(([slug, grams]) => {
    const food = POOL_BY_SLUG.get(slug)!;
    return { slug, name: food.name, role: 'protein', grams, measure: measureOf(food, grams), macros: NOTHING };
  }),
  macros: NOTHING,
});
const menu = (...meals: MenuMeal[]): DayMenu => ({ meals, totals: NOTHING, fiberG: 0, sodiumMg: 0, gap: null });
/** Siete días: los que se digan y los demás vacíos. */
const week = (days: Record<number, MenuMeal[]>): DayMenu[] => Array.from({ length: 7 }, (_, i) => menu(...(days[i] ?? [])));
const plan = (days: Record<number, MenuMeal[]>, gear = PLAIN) => planKitchen(week(days), DAY, gear);
const boxOf = (kitchen: Kitchen, offset: number, slot: SlotId) => kitchen.boxes.find(({ id }) => id === `${addDays(DAY, offset)} ${slot}`);
const slugs = (foods: { slug: string }[]) => foods.map(({ slug }) => slug);

describe('cuánto y dónde', () => {
  const CHICKEN = { 'pollo-pechuga-sin-piel-asada': 200 };
  const RICE = { 'arroz-blanco-cocido': 158 };
  const BEANS = { 'frijol-negro-cocido': 172 };
  const POTATO = { 'papa-cocida-con-cascara': 272 };
  const TORTILLA = { 'tortilla-maiz-comercial': 72 };

  test('un recipiente por comida con carne: lo cocido adentro y lo demás al servir', () => {
    const kitchen = plan({ 1: [meal('comida', { ...CHICKEN, ...BEANS, ...TORTILLA, 'salsa-roja': 36 })] });
    expect(boxOf(kitchen, 1, 'comida')).toMatchObject({ store: 'fridge', meal: { slot: 'comida', label: 'Comida' }, later: [] });
    expect(slugs(boxOf(kitchen, 1, 'comida')!.foods)).toEqual(['pollo-pechuga-sin-piel-asada', 'frijol-negro-cocido']);
    // La salsa se cuece, pero va aparte.
    expect(slugs(boxOf(kitchen, 1, 'comida')!.fresh)).toEqual(['tortilla-maiz-comercial', 'salsa-roja']);
    expect(kitchen.boxes.filter(({ meal: one }) => !one).map(({ foods }) => slugs(foods))).toEqual([['salsa-roja']]);
    // En crudo, con el producto de la lista del súper.
    expect(kitchen.steps.map(({ id, raw, yields }) => [id, raw, yields])).toEqual([
      ['frijol-negro-cocido', '70 g de frijol negro', '1 taza'],
      ['salsa-roja', '40 g de jitomate saladette', '2 cucharadas'],
      ['pollo-pechuga-sin-piel-asada', '270 g de pechuga de pollo sin hueso ni piel', '200 g'],
    ]);
    expect(kitchen.soak).toEqual([{ id: 'frijol-negro-cocido', raw: '70 g de frijol negro' }]);
  });

  test('tres días en el refri; después, congelado. El arroz, solo el mismo día', () => {
    const everyDay = (foods: Record<string, number>) => Object.fromEntries([0, 1, 2, 3, 4, 5, 6].map((i) => [i, [meal('cena', foods)]]));
    const stores = (kitchen: Kitchen) => kitchen.boxes.map(({ store }) => store);
    expect(stores(plan(everyDay({ ...CHICKEN, ...BEANS })))).toEqual(['fridge', 'fridge', 'fridge', 'fridge', 'freezer', 'freezer', 'freezer']);
    // De la comida del domingo a la del lunes ya pasaron más de 24 horas.
    expect(stores(plan(everyDay({ ...CHICKEN, ...RICE })))).toEqual(['fridge', 'freezer', 'freezer', 'freezer', 'freezer', 'freezer', 'freezer']);
  });

  test('la papa no se congela: la de los últimos días se cuece a media semana', () => {
    const kitchen = plan({ 3: [meal('cena', { ...CHICKEN, ...POTATO })], 5: [meal('comida', { ...CHICKEN, ...POTATO })], 6: [meal('desayuno', POTATO)] });
    expect(slugs(boxOf(kitchen, 3, 'cena')!.foods)).toContain('papa-cocida-con-cascara');
    expect(boxOf(kitchen, 5, 'comida')).toMatchObject({ store: 'freezer', foods: [{ slug: 'pollo-pechuga-sin-piel-asada' }], later: [{ slug: 'papa-cocida-con-cascara', grams: 272 }] });
    expect(kitchen.boxes.at(-1)).toMatchObject({ meal: null, store: 'midweek', date: addDays(DAY, 6) });
    // El día antes de la primera que la lleva; y cada tanda, con lo suyo.
    expect(kitchen.midweek).toMatchObject({ date: addDays(DAY, 4), steps: [{ id: 'papa-cocida-con-cascara', yields: '4 papas medianas' }] });
    expect(kitchen.steps.find(({ id }) => id === 'papa-cocida-con-cascara')?.yields).toBe('2 papas medianas');
    expect(plan({ 3: [meal('cena', POTATO)] }).midweek).toBeNull();
  });

  test('el día de cocinar: el desayuno ya pasó y la comida se sirve recién hecha', () => {
    const kitchen = plan({ 0: [meal('desayuno', BEANS), meal('comida', { ...CHICKEN, ...BEANS }), meal('cena', { ...CHICKEN, ...BEANS })] });
    expect(kitchen.boxes.map(({ id, store }) => [id, store])).toEqual([[`${DAY} comida`, 'now'], [`${DAY} cena`, 'fridge']]);
    expect(kitchen.steps.find(({ id }) => id === 'frijol-negro-cocido')?.yields).toBe('2 tazas');
  });

  test('lo que solo acompaña se junta por alimento, y no más de un kilo por recipiente', () => {
    const breakfasts = Object.fromEntries([1, 2, 3, 4, 5, 6].map((i) => [i, [meal('desayuno', { 'frijol-negro-cocido': 430, 'huevo-entero-crudo': 100 })]]));
    const kitchen = plan(breakfasts);
    expect(kitchen.boxes.map(({ date, until, store, foods }) => [daysBetween(DAY, date), daysBetween(DAY, until), store, foods[0].grams])).toEqual([
      [1, 2, 'fridge', 860], [3, 3, 'fridge', 430], [4, 5, 'freezer', 860], [6, 6, 'freezer', 430],
    ]);
    // Descongelado aguanta lo mismo que recién hecho: el arroz se congela por día.
    const rice = plan(Object.fromEntries([1, 2, 3, 4].map((i) => [i, [meal('comida', { ...RICE, 'huevo-entero-crudo': 100 })]])));
    expect(rice.boxes.map(({ date, until, store }) => [daysBetween(DAY, date), daysBetween(DAY, until), store])).toEqual([
      [1, 1, 'freezer'], [2, 2, 'freezer'], [3, 3, 'freezer'], [4, 4, 'freezer'],
    ]);
    // Dos cosas cocidas en el desayuno tampoco son un plato para llevar.
    expect(plan({ 1: [meal('desayuno', { ...BEANS, 'calabacita-cocida': 90 })] }).boxes.every(({ meal: one }) => one === null)).toBe(true);
    expect(plan({ 1: [meal('cena', { ...BEANS, 'calabacita-cocida': 90 })] }).boxes).toHaveLength(1);
  });

  test('el pescado se cuece ese día: crudo al refri hasta mañana y, después, al congelador', () => {
    const FISH = { 'tilapia-cocida': 200, ...RICE, 'brocoli-cocido': 78 };
    const kitchen = plan({ 1: [meal('cena', FISH)], 2: [meal('cena', FISH)] });
    expect(kitchen.fish).toMatchObject([{ slug: 'tilapia-cocida', portions: [{ amount: '250 g', store: 'fridge' }, { amount: '250 g', store: 'freezer' }] }]);
    expect(kitchen.steps.map(({ id }) => id)).not.toContain('tilapia-cocida');
    expect(slugs(boxOf(kitchen, 1, 'cena')!.fresh)).toEqual(['tilapia-cocida']);
  });

  test('la soya se cuenta en seco en el menú, y aquí ya remojada', () => {
    const SOY = { 'soya-texturizada-seca': 20, ...BEANS };
    const kitchen = plan({ 1: [meal('comida', SOY)], 2: [meal('comida', SOY)] });
    expect(boxOf(kitchen, 1, 'comida')!.foods[0]).toMatchObject({ grams: 60, measure: '60 g' });
    expect(kitchen.steps.find(({ id }) => id === 'soya-texturizada-seca')).toMatchObject({ raw: '40 g de soya texturizada', yields: '120 g' });
    // Con la mano, la palma ya está en lo que cuenta el menú.
    const byHand = planKitchen(week({ 1: [meal('comida', { 'soya-texturizada-seca': 35 })] }), DAY, PLAIN, true);
    expect(byHand.steps[0].yields).toBe('1 palma');
  });

  test('en la sartén, más carne son más tandas', () => {
    const step = (grams: number) => plan({ 1: [meal('comida', { 'pollo-pechuga-sin-piel-asada': grams })] }).steps[0];
    // 600 g crudos por tanda: 200, 600 y 1,000 g ya asados son una, dos y tres.
    expect([200, 600, 1000].map((grams) => step(grams).hands)).toEqual([18, 32, 46]);
    expect(step(1000)).toMatchObject({ raw: '1.35 kg de pechuga de pollo sin hueso ni piel', yields: '1 kg' });
  });

  test('en el horno caben dos charolas a la vez', () => {
    const OVEN = { pressure: false, oven: true };
    const minutes = (grams: number) => {
      const [{ alone, rounds }] = plan({ 1: [meal('comida', { 'cerdo-chuleta-asada': grams })] }, OVEN).steps;
      return [alone, rounds];
    };
    // 1.2 kg crudos por charola: hasta 2.4 kg es una ronda de 25 minutos.
    expect([minutes(200), minutes(1300), minutes(1900)]).toEqual([[25, 1], [25, 1], [50, 2]]);
    const three = plan({ 1: [meal('comida', { 'cerdo-chuleta-asada': 200, 'pavo-pechuga-asada': 200 }), meal('cena', { 'cerdo-filete-horneado': 200 })] }, OVEN);
    expect(three.steps.map(({ wait }) => wait > 0)).toEqual([false, false, true]);
    // 2.3 kg crudos llenan las dos.
    const full = plan({ 1: [meal('comida', { 'cerdo-chuleta-asada': 1300, 'pavo-pechuga-asada': 200 })] }, OVEN);
    expect(full.steps.map(({ wait }) => wait > 0)).toEqual([false, true]);
  });

  test('sin nada que cocer no inventa', () => {
    expect(plan({ 1: [meal('cena', { 'huevo-entero-crudo': 100, ...TORTILLA })] })).toMatchObject({ steps: [], boxes: [], soak: [], fish: [], midweek: null, minutes: { total: 0, hands: 0 } });
  });

  test('con olla exprés y horno cambia el cómo y tarda menos', () => {
    const days = { 1: [meal('comida', { ...CHICKEN, ...BEANS })] };
    const [plain, better] = [plan(days), plan(days, { pressure: true, oven: true })];
    expect(better.minutes.total).toBeLessThan(plain.minutes.total);
    expect(better.steps.map(({ how }) => how).join(' ')).toMatch(/silbe la olla.*al horno/);
    expect(plain.steps.map(({ how }) => how).join(' ')).not.toMatch(/horno|silbe/);
  });
});

test('entre semana: lo que ya pasó no sale, y lo congelado se pide la noche anterior', () => {
  const RICE = { 'pollo-pechuga-sin-piel-asada': 200, 'arroz-blanco-cocido': 158 };
  const kitchen = plan({
    1: [meal('cena', RICE)], 2: [meal('cena', RICE)], 3: [meal('comida', RICE), meal('cena', RICE)],
    4: [meal('desayuno', { 'frijol-negro-cocido': 172 }), meal('cena', { 'tilapia-cocida': 200 })],
  });
  const seen = (offset: number) => {
    const { days, shared, fish } = restOfWeek(kitchen, addDays(DAY, offset));
    return [days.map(({ date, thaw, meals }) => [daysBetween(DAY, date), thaw, meals.length]), shared.length, fish.length];
  };
  // El arroz de mañana se saca esta misma noche.
  expect(seen(0)).toEqual([[[1, ['cena'], 1], [2, ['cena'], 1], [3, ['comida', 'cena'], 2], [4, ['frijoles negros de la olla', 'tilapia sin cocer'], 0]], 1, 1]);
  // Lo de hoy ya se debió pasar anoche.
  expect(seen(3)).toEqual([[[3, [], 2], [4, ['frijoles negros de la olla', 'tilapia sin cocer'], 0]], 1, 1]);
  expect(seen(4)).toEqual([[], 1, 1]);
  expect(seen(5)).toEqual([[], 0, 0]);
});

test('el repaso sigue pendiente aunque se pase el día', () => {
  const POTATO = { 'papa-cocida-con-cascara': 272, 'pollo-pechuga-sin-piel-asada': 200 };
  const kitchen = plan({ 4: [meal('comida', POTATO)], 5: [meal('cena', POTATO)], 6: [meal('cena', { 'pollo-pechuga-sin-piel-asada': 200 })] });
  const state = (offset: number, done = {}) => repeatState(kitchen, done, addDays(DAY, offset));
  expect(kitchen.midweek!.date).toBe(addDays(DAY, 3));
  expect([0, 2, 3, 4, 5, 6].map((offset) => state(offset))).toEqual(['later', 'later', 'due', 'due', 'due', null]);
  // Hecho: ese día se queda, para ver a qué hora sale; después ya no estorba.
  const done = { [againId('papa-cocida-con-cascara')]: 1 };
  expect([3, 4].map((offset) => state(offset, done))).toEqual(['due', null]);
  // La papa del domingo no cuenta como la del repaso.
  expect(state(4, { 'papa-cocida-con-cascara': 1 })).toBe('due');
  expect(repeatState(plan({ 1: [meal('comida', POTATO)] }), {}, DAY)).toBeNull();
});

describe('cada alimento del plan', () => {
  /** Se come tal cual, o se cuece en un momento al servir. */
  const AS_IS = [
    'jamon-pavo', 'atun-agua-lata', 'sardina-tomate', 'tofu-firme', 'tempeh', 'edamame-cocido', 'proteina-soya', 'hummus',
    'tortilla-maiz-comercial', 'tostada-maiz', 'tortilla-harina-integral', 'elote-cocido', 'avena-hojuelas', 'granola-casera',
    'pan-integral', 'pan-arabe-integral', 'bolillo-frances', 'jitomate', 'espinaca-cruda', 'lechuga-romana', 'pepino', 'zanahoria',
    'champinon', 'jicama', 'pimiento-rojo', 'esparrago', 'limon', 'leche-soya',
  ];

  test('se sabe qué hacer con él: si agregas uno, decide aquí', () => {
    const left = POOL.filter(({ slug, group }) => !['lacteos', 'frutas', 'grasas'].includes(group) && !COOKS[slug] && !SAME_DAY[slug]).map(({ slug }) => slug);
    expect(left).toEqual(AS_IS);
    for (const slug of [...Object.keys(COOKS), ...Object.keys(SAME_DAY)]) expect(POOL_BY_SLUG.has(slug), slug).toBe(true);
  });

  test('ningún platillo junta arroz y papa: habría que congelarlo por el arroz, y la papa no aguanta', () => {
    const clash = DISHES.filter(({ slots }) =>
      slots.some((a) => a.foods.some((slug) => COOKS[slug]?.fridge) && slots.some((b) => a !== b && b.foods.some((slug) => COOKS[slug]?.freezes === false))),
    );
    expect(clash.map(({ id }) => id)).toEqual([]);
  });

  test('la carne dice su temperatura, y ninguna baja de la norma', () => {
    for (const { slug, group } of POOL.filter((food) => food.group === 'carnes' && COOKS[food.slug])) {
      const least = /pollo|pavo/.test(slug) ? 74 : /cerdo|molida/.test(slug) ? 68 : 63;
      // El chambarete hierve horas: no hace falta medirlo.
      if (slug !== 'res-chambarete-cocido') expect(COOKS[slug]!.centre, `${group} ${slug}`).toBe(least);
    }
    // En dietas con poca sal también se lee: nunca se pide sal.
    expect(Object.values(COOKS).flatMap((cook) => [cook!.how, cook!.pressure?.how, cook!.oven?.how]).join(' ')).not.toMatch(/\bsal\b/);
  });
});

describe('el orden', () => {
  const jobs = fc.uniqueArray(
    fc.record({
      id: fc.string({ minLength: 1, maxLength: 4 }), hands: fc.integer({ min: 1, max: 40 }), alone: fc.integer({ min: 0, max: 130 }),
      after: fc.integer({ min: 0, max: 10 }), on: fc.constantFrom<Job['on']>('pot', 'pan', 'oven'), trays: fc.constantFrom<1 | 2>(1, 2),
    }).map((job) => (job.on === 'pan' ? { ...job, alone: 0, after: 0 } : job)),
    { selector: ({ id }) => id, maxLength: 14 },
  );

  test('nunca pide cuatro manos, cinco hornillas ni tres charolas', async () => {
    await fc.assert(
      fc.property(jobs, (all) => {
        const { placed, total, hands } = placeJobs(all);
        expect(placed.map(({ id }) => id).sort()).toEqual(all.map(({ id }) => id).sort());
        expect(hands).toBe(all.reduce((sum, job) => sum + job.hands + job.after, 0));
        expect(total).toBeLessThanOrEqual(all.reduce((sum, job) => sum + job.hands + job.alone + job.after, 0));
        const busy = placed.flatMap(({ at, hands: start, after, end }) => [[at, at + start], [end - after, end]]).filter(([from, to]) => to > from).sort(([a], [b]) => a - b);
        busy.slice(1).forEach(([from], i) => expect(from).toBeGreaterThanOrEqual(busy[i][1]));
        for (const { at } of placed) {
          const lit = placed.filter((one) => one.on !== 'oven' && one.at <= at && at < one.at + one.hands + one.alone);
          expect(lit.length).toBeLessThanOrEqual(4);
          const baking = placed.filter((one) => one.on === 'oven' && one.at <= at && at < one.at + one.hands + one.alone);
          expect(baking.reduce((sum, one) => sum + one.trays!, 0)).toBeLessThanOrEqual(2);
        }
        // Lo que se cuece solo no se retira antes de tiempo.
        for (const { at, hands: start, alone, after, end } of placed) expect(end).toBeGreaterThanOrEqual(at + start + alone + after);
      }),
      { numRuns: 500 },
    );
  });

  test('primero lo que tarda solo, y mientras hierve se adelanta lo de la sartén', () => {
    const pot = (id: string, alone: number): Job => ({ id, hands: 4, alone, after: 0, on: 'pot' });
    const { placed } = placeJobs([{ id: 'pollo', hands: 18, alone: 0, after: 0, on: 'pan' }, pot('arroz', 28), pot('frijol', 90), pot('papa', 32), pot('camote', 35)]);
    // Tres ollas y la sartén; el arroz espera a que salga la papa.
    expect(placed.map(({ id, at, wait }) => [id, at, wait])).toEqual([['frijol', 0, 0], ['camote', 4, 0], ['papa', 8, 0], ['pollo', 12, 0], ['arroz', 30, 0]]);
    // Con cinco ollas no hay qué adelantar: se espera a la primera que salga.
    const five = placeJobs([pot('a', 90), pot('b', 80), pot('c', 70), pot('d', 30), pot('e', 20)]).placed;
    expect(five.map(({ id, at, wait }) => [id, at, wait])).toEqual([['a', 0, 0], ['b', 4, 0], ['c', 8, 0], ['d', 12, 0], ['e', 46, 30]]);
  });
});

describe('con cualquier plan', () => {
  const weekOf = (answers: NutriAnswers, start = DAY) => {
    const { targets } = buildNutriPlan(answers, { today: DAY });
    return weekContexts({ answers, targets } as Parameters<typeof weekContexts>[0], start, null);
  };
  const some = fc.record({ answers: profile, start: fc.integer({ min: 0, max: 60 }), pressure: fc.boolean(), oven: fc.boolean() });
  /** Cuánto hay de cada cosa. Se redondea hasta el final: en cada suma, el orden cambiaría el total. */
  const sumOf = (foods: { slug: string; grams: number }[]) => {
    const sums = new Map<string, number>();
    for (const { slug, grams } of foods) sums.set(slug, (sums.get(slug) ?? 0) + grams);
    return new Map([...sums].sort(([a], [b]) => a.localeCompare(b)).map(([slug, grams]) => [slug, Math.round(grams * 1000) / 1000]));
  };

  test('no falta ni sobra comida, y nada se guarda donde no aguanta', async () => {
    await fc.assert(
      fc.property(some, ({ answers, start, ...gear }) => {
        const contexts = weekOf(answers, addDays(DAY, start));
        const day = contexts[0].date;
        const menus = contexts.map(buildDayMenu);
        const kitchen = planKitchen(menus, day, gear, answers.tracking === 'portions');
        // Lo de los recipientes es lo del menú, sin la mañana del primer día.
        const wanted = sumOf(
          menus
            .flatMap(({ meals }, i) => meals.filter(({ slot }) => i > 0 || (slot !== 'desayuno' && slot !== 'media-manana')))
            .flatMap(({ items }) => items.filter(({ slug }) => COOKS[slug]))
            .map(({ slug, grams }) => ({ slug, grams: grams * (COOKS[slug]!.grows ?? 1) })),
        );
        expect([...sumOf(kitchen.boxes.flatMap(({ foods, later }) => [...foods, ...later]))]).toEqual([...wanted]);
        // Y se cuece todo: cada cosa tiene su paso, una vez por tanda.
        expect(new Set([...kitchen.steps, ...(kitchen.midweek?.steps ?? [])].map(({ id }) => id))).toEqual(new Set(wanted.keys()));

        const again = kitchen.midweek ? daysBetween(day, kitchen.midweek.date) : null;
        for (const { date, until, foods, later, store, meal: one } of kitchen.boxes) {
          const [first, last] = [daysBetween(day, date), daysBetween(day, until)];
          expect(foods.length + later.length).toBeGreaterThan(0);
          for (const { slug } of foods) {
            if (store === 'fridge') expect(last).toBeLessThanOrEqual(COOKS[slug]!.fridge ?? 3);
            if (store === 'freezer') expect(COOKS[slug]!.freezes, slug).not.toBe(false);
          }
          if (store === 'now') expect([first, one?.slot]).toEqual([0, 'comida']);
          if (later.length || store === 'midweek') {
            expect(first).toBeGreaterThan(again!);
            expect(last - again!).toBeLessThanOrEqual(3);
          }
          if (!one && foods[0].grams > 1000) expect(date).toBe(until);
          // Se descongela entero la noche anterior: tiene que alcanzar a comerse.
          if (store === 'freezer') expect(last - first).toBeLessThan(Math.max(1, COOKS[foods[0].slug]!.fridge ?? 3));
        }
        // Con lo de la lista del súper alcanza: lo que se pide pesar, ya redondeado, no la pasa.
        const asked = new Map<string, { grams: number; times: number }>();
        const ask = (slug: string, text: string) => {
          const [, amount, unit] = text.match(/^([\d.]+) (k?g)\b/) ?? [];
          if (!unit) return;
          const { id } = GOOD_BY_FOOD.get(slug)!;
          const { grams, times } = asked.get(id) ?? { grams: 0, times: 0 };
          asked.set(id, { grams: grams + Number(amount) * (unit === 'kg' ? 1000 : 1), times: times + 1 });
        };
        for (const { id, raw } of [...kitchen.steps, ...(kitchen.midweek?.steps ?? [])]) ask(id, raw);
        for (const { slug, portions } of kitchen.fish) for (const { amount } of portions) ask(slug, amount);
        const list = new Map(needsFor(menus).map(({ good, grams }) => [good, grams]));
        for (const [good, { grams, times }] of asked) expect(grams).toBeLessThanOrEqual(Math.ceil(list.get(good)! / 50) * 50 + 5 * times);
        expect(kitchen.minutes.hands).toBeLessThanOrEqual(kitchen.minutes.total);
        expect(JSON.stringify(kitchen)).not.toMatch(/undefined|NaN|null null/);
      }),
      { numRuns: 60 },
    );
  }, 20_000);

  test('cocinar menos cosas: de verdad menos, el día sigue cuadrando y nada nuevo que cocer', async () => {
    let found = 0;
    await fc.assert(
      fc.property(some, ({ answers, start, ...gear }) => {
        const contexts = weekOf(answers, addDays(DAY, start));
        const fewer = cookFewer(contexts, gear);
        if (!fewer) return;
        found += 1;
        const before = contexts.map(buildDayMenu);
        const kitchen = planKitchen(before, contexts[0].date, gear, answers.tracking === 'portions');
        const size = (one: Kitchen) => one.steps.length + (one.midweek?.steps.length ?? 0);
        expect(size(fewer.kitchen)).toBeLessThanOrEqual(size(kitchen) - fewer.swaps.length);
        expect(fewer.kitchen.minutes.hands + fewer.kitchen.minutes.total).toBeLessThan(kitchen.minutes.hands + kitchen.minutes.total);
        const after = fewer.contexts.map(buildDayMenu);
        after.forEach(({ gap }, i) => expect(gap === null || before[i].gap !== null).toBe(true));
        const cooked = new Set(before.flatMap(({ meals }) => meals.flatMap(({ items }) => items.map(({ slug }) => slug))));
        for (const { from, to } of fewer.swaps) {
          expect(cooked.has(to)).toBe(true);
          expect(from).not.toBe(to);
        }
        // Guardados como cualquier cambio del menú, dan la misma semana.
        const kept = new Map<string, string>();
        const phone = { length: 0, key: () => null, getItem: (key: string) => kept.get(key) ?? null, setItem: (key: string, value: string) => void kept.set(key, value), removeItem: (key: string) => void kept.delete(key) } satisfies DayStorage;
        for (const { date, slot, from, to } of fewer.swaps) saveDay(phone, date, addSwap(loadDay(phone, date), slot, from, to));
        const { targets } = buildNutriPlan(answers, { today: DAY });
        expect(weekMenus({ answers, targets } as Parameters<typeof weekMenus>[0], contexts[0].date, phone)).toEqual(after);
      }),
      { numRuns: 200 },
    );
    // Hay propuesta en uno de cada tres planes: menos de 30 en 200 no pasa por azar.
    expect(found).toBeGreaterThan(30);
  }, 30_000);
});

describe('cómo se dice', () => {
  test('el tiempo, de cinco en cinco y hacia arriba', () => {
    expect([0, 3, 5, 61, 119, 120, 130].map(duration)).toEqual(['0 min', '5 min', '5 min', '1 h 5 min', '2 h', '2 h', '2 h 10 min']);
  });

  test('el día: el próximo domingo, y si ya pasó', () => {
    expect(['2026-12-25', '2026-12-26', '2026-12-27', '2026-12-28'].map(nextSunday)).toEqual(['2026-12-27', '2026-12-27', '2026-12-27', '2027-01-03']);
    expect(['2026-12-25', '2026-12-27', '2026-12-30'].map((today) => cookingDay(DAY, today))).toEqual(['Cocinas el domingo 27', 'Cocinas hoy', 'Cocinaste el domingo 27']);
    expect(dayName('2027-01-02')).toBe('Sábado 2');
  });

  test('los recipientes, por tamaño: lo recién hecho y el repaso no cuentan', () => {
    const box = (grams: number, store: Box['store'] = 'fridge'): Box => ({
      id: String(grams), date: DAY, until: DAY, meal: null, foods: [{ slug: 'x', name: 'X', grams, measure: '' }], later: [], fresh: [], store,
    });
    expect(containersText([])).toBe('0 recipientes');
    expect(containersText([box(100)])).toBe('1 recipiente de 1/4 de litro');
    expect(containersText([box(300), box(320, 'freezer')])).toBe('2 recipientes de medio litro');
    expect(containersText([box(100), box(300), box(310), box(1000), box(300, 'now'), box(300, 'midweek')])).toBe(
      '4 recipientes: 1 de 1/4 de litro, 2 de medio litro y 1 de litro y medio',
    );
  });

  test('lo congelado se pasa la noche anterior', () => {
    expect(thawText('2026-12-31', '2026-12-30')).toBe('Esta noche pasa al refri');
    expect(thawText('2027-01-02', '2026-12-30')).toBe('El viernes en la noche pasa al refri');
    expect([['a'], ['a', 'b'], ['a', 'b', 'c']].map(listText)).toEqual(['a', 'a y b', 'a, b y c']);
    expect(spanText({ date: '2026-12-31', until: '2026-12-31' })).toBe('para el jueves');
    expect(spanText({ date: DAY, until: '2026-12-30' })).toBe('de domingo a miércoles');
  });
});

test('qué días ya están cocinados, y hasta cuándo se sigue cocinando', () => {
  const state = { ...NO_KITCHEN, started: { kitchen: plan({}), done: {} } };
  expect([-1, 0, 6, 7].map((offset) => isCooked(state, addDays(DAY, offset)))).toEqual([false, true, true, false]);
  expect(isCooked(NO_KITCHEN, DAY)).toBe(false);
  const next = addDays(DAY, 1);
  expect([stillCooking(DAY, DAY, 23), stillCooking(DAY, next, 0), stillCooking(DAY, next, 4), stillCooking(DAY, next, 5), stillCooking(DAY, addDays(DAY, 2), 0)]).toEqual([true, true, true, false, false]);
});

describe('en el teléfono', () => {
  const phone = () => {
    const kept = new Map<string, string>();
    return { getItem: (key: string) => kept.get(key) ?? null, setItem: (key: string, value: string) => void kept.set(key, value), kept };
  };
  const kitchen = plan({ 1: [meal('comida', { 'pollo-pechuga-sin-piel-asada': 200 })] });
  const state: KitchenState = { gear: { pressure: true, oven: false }, started: { kitchen, done: { 'pollo-pechuga-sin-piel-asada': 1_800_000_000_000 } } };

  test('lo empezado sigue hasta el último día que cubre, y luego se olvida', () => {
    const box = phone();
    saveKitchen(box, state);
    for (const day of [0, 3, 6]) expect(loadKitchen(box, addDays(DAY, day))).toEqual(state);
    for (const day of [-1, 7]) expect(loadKitchen(box, addDays(DAY, day))).toEqual({ gear: state.gear, started: null });
  });

  test('sin nada, con basura, de otra versión o sin almacenamiento, empieza de cero', () => {
    const box = phone();
    expect(loadKitchen(box, DAY)).toEqual(NO_KITCHEN);
    expect(loadKitchen(null, DAY)).toEqual(NO_KITCHEN);
    for (const bad of ['{', '[]', '7', '{"v":1,"started":{}}', '{"v":1,"started":{"kitchen":{"day":"2026-12-27"}}}', JSON.stringify({ ...state, v: 0 })]) {
      box.setItem('hierro83-cocina', bad);
      expect(loadKitchen(box, DAY).started).toBeNull();
    }
    const broken = { getItem: () => { throw new Error('bloqueado'); }, setItem: () => { throw new Error('lleno'); } };
    expect(loadKitchen(broken, DAY)).toEqual(NO_KITCHEN);
    expect(() => saveKitchen(broken, state)).not.toThrow();
  });
});
