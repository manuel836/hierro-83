/**
 * Menú del día: casos legibles y reglas sobre perfiles inventados. Sin red.
 */
import * as fc from 'fast-check';
import { describe, expect, test } from 'vitest';
import library from '../data/foods-usda.json';
import { GOOD_BY_FOOD, GOOD_BY_ID } from '../lib/market/goods';
import { AWAY_SLUGS } from '../lib/nutriplan/away';
import { DISHES } from '../lib/nutriplan/dishes';
import type { Draft } from '../lib/nutriplan/draft';
import { buildDayMenu, dishOptions, foodOptions, measureOf, type MenuContext } from '../lib/nutriplan/menu';
import { buildNutriPlan } from '../lib/nutriplan/plan';
import { fits, POOL, POOL_BY_SLUG } from '../lib/nutriplan/pool';
import type { DayMenu, Diet, NutriAnswers } from '../lib/nutriplan/types';
import { VALUES } from '../lib/nutriplan/values';
import { addDays, ALL, context, ctxArb, profile, slugs, TODAY } from './nutriplan-menus';

/** Fracción de perfiles sin alergias ni exclusiones cuyo menú cuadra. */
async function fitRate(diets: Diet[], runs: number): Promise<number> {
  const cases = await fc.sample(ctxArb(diets, false), { numRuns: runs, seed: 83 });
  expect(cases.length).toBe(runs);
  return cases.filter((c) => buildDayMenu(c).gap === null).length / runs;
}

// -------------------------------------------------------------- Pruebas

describe('valores', () => {
  test('values.ts coincide con data/foods-usda.json', () => {
    const byslug = new Map(library.map((f) => [f.slug, f]));
    const used = new Set([...POOL.map((f) => f.slug), ...AWAY_SLUGS]);
    expect([...VALUES.keys()].sort()).toEqual([...used].sort());
    for (const slug of used) {
      const f = byslug.get(slug);
      expect(VALUES.get(slug), slug).toEqual({
        slug,
        kcal: f?.kcal,
        protein: f?.protein_g,
        carbs: f?.carbs_g,
        fat: f?.fat_g,
        fiber: f?.micronutrients.fiber_g ?? 0,
        sodium: f?.micronutrients.sodium_mg ?? 0,
      });
    }
  });
});

describe('medidas', () => {
  const measure = (slug: string, units: number) => {
    const food = POOL_BY_SLUG.get(slug)!;
    return measureOf(food, units * food.unit.grams);
  };

  test('gramos, fracciones y plurales', () => {
    expect(measure('pollo-pechuga-sin-piel-asada', 18)).toBe('180 g');
    expect(measure('frijol-negro-cocido', 0.5)).toBe('1/2 taza');
    expect(measure('frijol-negro-cocido', 1)).toBe('1 taza');
    expect(measure('frijol-negro-cocido', 1.5)).toBe('1 1/2 tazas');
    expect(measure('tortilla-maiz-comercial', 3)).toBe('3 tortillas');
    expect(measure('aguacate-hass', 0.25)).toBe('1/4 aguacate');
    expect(measure('aguacate-hass', 1.25)).toBe('1 1/4 aguacates');
  });
});

describe('con la mano', () => {
  const byHand = (slug: string, grams: number) => measureOf(POOL_BY_SLUG.get(slug)!, grams, true);

  test('palmas, puños y pulgares en vez de gramos; lo demás, igual', () => {
    expect(byHand('pollo-pechuga-sin-piel-asada', 120)).toBe('1 palma');
    expect(byHand('pollo-pechuga-sin-piel-asada', 150)).toBe('1 1/2 palmas');
    expect(byHand('queso-fresco', 20)).toBe('1/2 palma');
    expect(byHand('lechuga-romana', 120)).toBe('2 1/2 puños');
    expect(byHand('almendra-tostada', 20)).toBe('2 pulgares');
    expect(byHand('tortilla-maiz-comercial', 72)).toBe('3 tortillas');
  });

  test('sin números, ningún alimento pide báscula', async () => {
    let seen = 0;
    await fc.assert(
      fc.asyncProperty(ctxArb(ALL, true), async (c) => {
        const answers = { ...c.answers, tracking: 'portions' as const };
        for (const item of buildDayMenu({ ...c, answers }).meals.flatMap((m) => m.items)) {
          seen += 1;
          expect(item.measure, item.slug).not.toMatch(/\d g$/);
        }
      }),
      { numRuns: 200 },
    );
    expect(seen).toBeGreaterThan(2000);
  });
});

describe('casos', () => {
  const mexican = context(profile({ method: 'mexican' }));
  const menu = buildDayMenu(mexican);

  test('cuatro comidas que cuadran, con título completo', () => {
    expect(menu.meals.map((m) => m.slot)).toEqual(['desayuno', 'comida', 'tarde', 'cena']);
    expect(menu.gap).toBeNull();
    for (const meal of menu.meals) {
      expect(meal.title).not.toContain('{');
      expect(meal.title[0]).toBe(meal.title[0].toUpperCase());
    }
    expect(new Set(menu.meals.map((m) => m.dishId)).size).toBe(4);
  });

  test('fijar otro platillo solo cambia esa comida', () => {
    const [option] = dishOptions(mexican, 'cena');
    expect(option.id).not.toBe(menu.meals[3].dishId);
    const changed = buildDayMenu({ ...mexican, overrides: { dishes: { cena: option.id } } });
    expect(changed.meals[3].dishId).toBe(option.id);
    expect(changed.meals.slice(0, 3)).toEqual(menu.meals.slice(0, 3));
  });

  test('dishOptions respeta el límite y no repite el actual', () => {
    const options = dishOptions(mexican, 'comida', 3);
    expect(options).toHaveLength(3);
    expect(options.map((o) => o.id)).not.toContain(menu.meals[1].dishId);
  });

  test('cambiar un alimento conserva el platillo y lo demás', () => {
    let changes = 0;
    for (const meal of menu.meals) {
      for (const item of meal.items) {
        const [other] = foodOptions(mexican, meal.slot, item.slug);
        if (!other) continue;
        const next = buildDayMenu({ ...mexican, overrides: { foods: { [meal.slot]: { [item.slug]: other.slug } } } });
        const after = next.meals.find((m) => m.slot === meal.slot)!;
        expect(after.dishId).toBe(meal.dishId);
        expect(after.items.map((i) => i.slug)).not.toContain(item.slug);
        for (const m of next.meals.filter((m) => m.slot !== meal.slot)) {
          expect(m.dishId).toBe(menu.meals.find((x) => x.slot === m.slot)!.dishId);
        }
        changes += 1;
      }
    }
    expect(changes).toBeGreaterThan(5);
  });

  test('en 14 días salen al menos 5 comidas distintas; con menú fijo, 2 o menos', () => {
    const lunches = (method: 'flexible' | 'mexican' | 'structured') => {
      const answers = profile({ method });
      return new Set(
        Array.from({ length: 14 }, (_, i) => buildDayMenu(context(answers, addDays(i))).meals[1].title),
      ).size;
    };
    expect(lunches('flexible')).toBeGreaterThanOrEqual(5);
    expect(lunches('mexican')).toBeGreaterThanOrEqual(5);
    expect(lunches('structured')).toBeLessThanOrEqual(2);
  });

  test('la forma de comer manda en la mayoría de los platillos', () => {
    for (const method of ['mexican', 'mediterranean', 'dash', 'high-carb', 'low-carb'] as const) {
      const answers = profile({ method });
      const meals = Array.from({ length: 14 }, (_, i) => buildDayMenu(context(answers, addDays(i))).meals).flat();
      const own = meals.filter((m) => DISHES.find((d) => d.id === m.dishId)!.suits.includes(method));
      expect(own.length / meals.length, method).toBeGreaterThan(0.5);
    }
  });

  test('menos de 30 ms por menú, de media', async () => {
    const cases = await fc.sample(ctxArb(ALL, true), { numRuns: 150, seed: 7 });
    const start = performance.now();
    for (const c of cases) buildDayMenu(c);
    expect((performance.now() - start) / cases.length).toBeLessThan(30);
  });
});

describe('una compra por semana', () => {
  const week = (over: Draft, start: number): DayMenu[] => {
    const answers = profile({ cooking: 'cook', ...over });
    return Array.from({ length: 7 }, (_, i) => buildDayMenu(context(answers, addDays(start + i))));
  };
  const starts = Array.from({ length: 12 }, (_, i) => i * 9);
  const average = (values: number[]) => values.reduce((a, b) => a + b, 0) / values.length;
  const goodsOf = (menus: DayMenu[]) => new Set(menus.flatMap(slugs).map((s) => GOOD_BY_FOOD.get(s)!.id));

  // Con un sorteo distinto cada día eran 56, con siete carnes.
  test.each([
    ['tight', 30, 3],
    ['normal', 35, 5],
    ['free', 45, 7],
  ] as const)('presupuesto %s: la semana sale con %i productos o menos', (budget, goods, meats) => {
    const weeks = starts.map((start) => [...goodsOf(week({ budget }, start))]);
    expect(average(weeks.map((w) => w.length))).toBeLessThanOrEqual(goods);
    const fresh = weeks.map((w) => w.filter((id) => ['carnes', 'pescados'].includes(GOOD_BY_ID.get(id)!.aisle)));
    expect(average(fresh.map((w) => w.length))).toBeLessThanOrEqual(meats);
  });

  test('con presupuesto ajustado la proteína de comida y cena es casi siempre barata', () => {
    const cheap = (budget: NutriAnswers['budget']) => {
      const mains = starts
        .flatMap((start) => week({ budget }, start))
        .flatMap((menu) => menu.meals.filter((m) => m.slot === 'comida' || m.slot === 'cena'))
        .flatMap((meal) => meal.items.filter((i) => i.role === 'protein').slice(0, 1));
      return mains.filter((i) => POOL_BY_SLUG.get(i.slug)!.cost === 1).length / mains.length;
    };
    expect(cheap('tight')).toBeGreaterThan(0.85);
    expect(cheap('tight')).toBeGreaterThan(cheap('free') + 0.2);
  });

  test('atún: una vez al día y no más de cuatro días por semana', () => {
    for (const budget of ['tight', 'normal', 'free'] as const) {
      for (const start of starts) {
        const days = week({ budget }, start).map((m) => slugs(m).filter((s) => s === 'atun-agua-lata').length);
        expect(Math.max(...days), budget).toBeLessThanOrEqual(1);
        expect(days.filter(Boolean).length, budget).toBeLessThanOrEqual(4);
      }
    }
  });

  test('la comida no se repite dos días seguidos y en nueve semanas rota', () => {
    const lunches = starts.slice(0, 7).flatMap((_, i) => week({}, i * 7)).map((m) => m.meals.find((x) => x.slot === 'comida')!.dishId);
    lunches.forEach((id, i) => i > 0 && expect(id, `día ${i}`).not.toBe(lunches[i - 1]));
    const times = [...new Set(lunches)].map((id) => lunches.filter((x) => x === id).length);
    expect(times.length).toBeGreaterThanOrEqual(7);
    expect(Math.max(...times) / lunches.length).toBeLessThanOrEqual(0.25);
  });
});

describe('reglas con perfiles inventados', () => {
  test('nunca sale un alimento prohibido y cada cantidad es válida', async () => {
    let items = 0;
    await fc.assert(
      fc.asyncProperty(ctxArb(ALL, true), async (c) => {
        const a = c.answers;
        const menu = buildDayMenu(c);
        for (const item of menu.meals.flatMap((m) => m.items)) {
          items += 1;
          const food = POOL_BY_SLUG.get(item.slug)!;
          expect(fits(food, a.diet, a.allergens), item.slug).toBe(true);
          expect([...a.excluded, ...a.unavailable]).not.toContain(item.slug);
          if (a.lowSodium || a.method === 'dash') expect(food.salty ?? false, item.slug).toBe(false);
          const steps = item.grams / (food.unit.grams * food.step);
          expect(Math.abs(steps - Math.round(steps)), item.slug).toBeLessThan(0.001);
          const units = item.grams / food.unit.grams;
          expect(units).toBeGreaterThanOrEqual(food.min - 0.001);
          expect(units).toBeLessThanOrEqual(food.max + 0.001);
          const v = VALUES.get(item.slug)!;
          expect(Math.abs(item.macros.kcal - (v.kcal * item.grams) / 100)).toBeLessThan(0.06);
          expect(Math.abs(item.macros.proteinG - (v.protein * item.grams) / 100)).toBeLessThan(0.06);
          expect(Math.abs(item.macros.carbsG - (v.carbs * item.grams) / 100)).toBeLessThan(0.06);
          expect(Math.abs(item.macros.fatG - (v.fat * item.grams) / 100)).toBeLessThan(0.06);
        }
        for (const key of ['kcal', 'proteinG', 'carbsG', 'fatG'] as const) {
          let day = 0;
          for (const meal of menu.meals) {
            const sum = meal.items.reduce((s, i) => s + i.macros[key], 0);
            expect(meal.macros[key]).toBeCloseTo(sum, 1);
            day += sum;
          }
          expect(menu.totals[key]).toBeCloseTo(day, 1);
        }
      }),
      { numRuns: 300 },
    );
    expect(items).toBeGreaterThan(2000);
  });

  test('sin alergias ni exclusiones cuadra en 97 % (vegano, 85 %)', async () => {
    const rate = await fitRate(['omnivore', 'pescatarian', 'vegetarian'], 1500);
    const vegan = await fitRate(['vegan'], 600);
    console.log(`cuadra: ${(rate * 100).toFixed(1)} %, vegano ${(vegan * 100).toFixed(1)} %`);
    expect(rate).toBeGreaterThanOrEqual(0.97);
    expect(vegan).toBeGreaterThanOrEqual(0.85);
  }, 60_000);

  test('ni con varias alergias se come atún más de cuatro días por semana', async () => {
    const cases = await fc.sample(ctxArb(['omnivore', 'pescatarian'], true), { numRuns: 250, seed: 11 });
    for (const c of cases) {
      const day = Math.round((Date.parse(c.date) - Date.parse(TODAY)) / 86_400_000);
      const menus = Array.from({ length: 7 }, (_, i) => buildDayMenu({ ...c, date: addDays(day + i) }));
      expect(menus.filter((m) => slugs(m).includes('atun-agua-lata')).length).toBeLessThanOrEqual(4);
    }
  });

  test('cetogénica: 50 g de carbohidrato o menos', async () => {
    let seen = 0;
    await fc.assert(
      fc.asyncProperty(ctxArb(['omnivore', 'pescatarian'], true), async (c) => {
        const answers = { ...c.answers, method: 'keto' as const };
        const menu = buildDayMenu({ ...c, answers, target: buildNutriPlan(answers, { today: TODAY }).targets.default });
        seen += menu.meals.length;
        expect(menu.totals.carbsG).toBeLessThanOrEqual(50);
      }),
      { numRuns: 200 },
    );
    expect(seen).toBeGreaterThan(500);
  });

  test('cetogénica: con un solo bocadillo posible tres veces al día, tampoco pasa de 50 g', () => {
    // Las porciones mínimas ya sumaban 51.7 g: edamame, pepino y aguacate en cada uno.
    const answers = profile({
      method: 'keto',
      goal: 'maintain',
      weightText: '60',
      diet: 'pescatarian',
      trainingDays: 0,
      meals: 6,
      cooking: 'none',
      allergens: ['lactose', 'egg', 'peanut'],
      excluded: ['aceite-oliva'],
      unavailable: ['camaron-cocido', 'tofu-firme'],
    });
    for (let day = 0; day < 28; day++) {
      const menu = buildDayMenu(context(answers, addDays(day)));
      expect(menu.totals.carbsG).toBeLessThanOrEqual(50);
      for (const { title } of menu.meals) expect(title).not.toMatch(/con$|con y|  /);
    }
  });

  test('DASH: 2,300 mg de sodio o menos en 95 %', async () => {
    const cases = (await fc.sample(ctxArb(ALL, false), { numRuns: 400, seed: 23 })).map((c) => {
      const answers = { ...c.answers, method: 'dash' as const };
      return { ...c, answers, target: buildNutriPlan(answers, { today: TODAY }).targets.default };
    });
    const under = cases.filter((c) => buildDayMenu(c).sodiumMg <= 2300).length;
    expect(under / cases.length).toBeGreaterThanOrEqual(0.95);
  });

  test('mismo contexto, mismo menú', async () => {
    await fc.assert(
      fc.asyncProperty(ctxArb(ALL, true), async (c) => {
        expect(buildDayMenu(structuredClone(c))).toEqual(buildDayMenu(c));
      }),
      { numRuns: 100 },
    );
  });

  const without = (c: MenuContext, slug: string): MenuContext => ({
    ...c,
    answers: { ...c.answers, unavailable: [...c.answers.unavailable, slug] },
  });

  test('quitar un alimento que no sale no cambia nada', async () => {
    await fc.assert(
      fc.asyncProperty(ctxArb(ALL, true), fc.nat(), async (c, n) => {
        const menu = buildDayMenu(c);
        const unused = POOL.map((f) => f.slug).filter((s) => !slugs(menu).includes(s));
        expect(buildDayMenu(without(c, unused[n % unused.length]))).toEqual(menu);
      }),
      { numRuns: 1000 },
    );
  }, 60_000);

  test('quitar un alimento que sale solo cambia sus comidas y cantidades posteriores', async () => {
    let checked = 0;
    await fc.assert(
      fc.asyncProperty(ctxArb(ALL, true), fc.nat(), async (c, n) => {
        const menu = buildDayMenu(c);
        const used = slugs(menu);
        fc.pre(used.length > 0);
        const slug = used[n % used.length];
        const next = buildDayMenu(without(c, slug));
        const first = menu.meals.findIndex((m) => m.items.some((i) => i.slug === slug));
        expect(next.meals.slice(0, first)).toEqual(menu.meals.slice(0, first));
        for (const [index, meal] of menu.meals.entries()) {
          const after = next.meals[index];
          if (meal.items.some((i) => i.slug === slug)) continue;
          // Un platillo que ya no se puede armar puede mover los de después.
          if (menu.meals.slice(0, index).some((m, i) => next.meals[i].dishId !== m.dishId)) break;
          // Única excepción, el atún va una vez al día: si el reemplazo fue atún, después ya no puede haber otro.
          const tuna = (meals: DayMenu['meals']) =>
            meals.slice(0, index).some((m) => m.items.some((i) => i.slug === 'atun-agua-lata'));
          if (after.dishId !== meal.dishId && tuna(next.meals) && !tuna(menu.meals)) {
            expect(after.items.map((i) => i.slug)).not.toContain('atun-agua-lata');
            break;
          }
          // Y al revés: sin el atún que ya se había servido, un platillo que lo repetía se arma con otra cosa.
          if (after.dishId !== meal.dishId && slug === 'atun-agua-lata' && tuna(menu.meals)) {
            const { slots } = DISHES.find(({ id }) => id === after.dishId)!;
            expect(slots.some((s) => s.foods.includes('atun-agua-lata')), after.dishId).toBe(true);
            break;
          }
          expect(after.dishId, meal.slot).toBe(meal.dishId);
          checked += 1;
        }
      }),
      { numRuns: 500 },
    );
    expect(checked).toBeGreaterThan(500);
  }, 60_000);
});
