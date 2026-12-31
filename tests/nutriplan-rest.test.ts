/**
 * «Hoy comí fuera»: qué les pasa a las comidas que faltan cuando una fue otra cosa.
 * Casos legibles y reglas sobre miles de días inventados. Sin red.
 */
import * as fc from 'fast-check';
import { describe, expect, test } from 'vitest';
import type { NutritionTarget } from '../lib/foods/store';
import { buildDayMenu, dishOptions, type MenuContext } from '../lib/nutriplan/menu';
import { LEAST, MOST, onTarget, scaleFor } from '../lib/nutriplan/rest';
import type { Done, SlotId } from '../lib/nutriplan/types';
import { ALL, context, ctxArb, profile } from './nutriplan-menus';

const NOTHING: NutritionTarget = { kcal: 0, proteinG: 0, carbsG: 0, fatG: 0 };
const KEYS = ['kcal', 'proteinG', 'carbsG', 'fatG'] as const;
const times = (m: NutritionTarget, n: number): NutritionTarget => ({
  kcal: m.kcal * n,
  proteinG: m.proteinG * n,
  carbsG: m.carbsG * n,
  fatG: m.fatG * n,
});
const energy = (m: NutritionTarget) => m.proteinG * 4 + m.carbsG * 4 + m.fatG * 9;
const ate = (slot: SlotId, macros: NutritionTarget): Done => ({ ate: { [slot]: macros }, logged: {} });

/** 5 tacos de carne y un refresco. */
const TACOS: NutritionTarget = { kcal: 1067, proteinG: 49, carbsG: 121, fatG: 44 };

describe('scaleFor: por cuánto cambia lo que falta', () => {
  const planned = { kcal: 800, proteinG: 60, carbsG: 80, fatG: 27 };

  test('lo que cabe se reparte tal cual', () => {
    const scale = scaleFor(times(planned, 0.8), planned);
    for (const key of KEYS) expect(scale[key]).toBeCloseTo(0.8);
  });

  test('la proteína solo baja si la del día ya está; mientras, cede lo demás', () => {
    const scale = scaleFor({ ...times(planned, 0.7), proteinG: planned.proteinG }, planned);
    expect(scale.kcal).toBeCloseTo(0.7);
    expect(scale.proteinG).toBeCloseTo(1);
    expect(scale.carbsG).toBeLessThan(0.7);
    expect(scale.fatG).toBeLessThan(0.7);
    expect(scaleFor({ ...planned, proteinG: 0 }, planned).proteinG).toBeCloseTo(LEAST);
  });

  test('nunca menos de dos tercios ni más de una vez y media', () => {
    // La app lo dice con estas palabras: si cambia, cambia también el texto.
    expect([LEAST, MOST]).toEqual([2 / 3, 1.5]);
    expect(scaleFor(NOTHING, planned).kcal).toBeCloseTo(LEAST);
    expect(scaleFor(times(planned, -1), planned).kcal).toBeCloseTo(LEAST);
    expect(scaleFor(times(planned, 9), planned).kcal).toBeCloseTo(MOST);
  });

  test('si faltó proteína, sube y lo demás le hace lugar', () => {
    const scale = scaleFor({ ...planned, proteinG: 75 }, planned);
    expect(scale.kcal).toBeCloseTo(1);
    expect(scale.proteinG).toBeCloseTo(1.25);
    expect(scale.carbsG).toBeLessThan(1);
  });

  test('la proteína sube sin volverse casi toda la comida', () => {
    const scale = scaleFor({ kcal: 560, proteinG: 200, carbsG: 40, fatG: 10 }, planned);
    expect(planned.proteinG * scale.proteinG * 4).toBeLessThanOrEqual(planned.kcal * scale.kcal * 0.46);
    expect(scale.proteinG).toBeGreaterThan(1);
  });

  test('una comida que es pura proteína no se va al infinito', () => {
    const shake = { kcal: 120, proteinG: 30, carbsG: 0, fatG: 5e-324 };
    for (const left of [NOTHING, times(shake, 1.2)]) {
      for (const key of KEYS) expect(Number.isFinite(scaleFor(left, shake)[key])).toBe(true);
    }
  });

  test('si lo de fuera llevó mucha grasa, lo que falta lleva menos', () => {
    const scale = scaleFor({ ...planned, carbsG: 100, fatG: 5 }, planned);
    expect(scale.fatG).toBeLessThan(scale.carbsG);
  });

  test('las partes suman las calorías de la comida, con cualquier número', async () => {
    const macro = fc.double({ min: -300, max: 400, noNaN: true });
    const some = fc.double({ min: 0, max: 200, noNaN: true });
    await fc.assert(
      fc.asyncProperty(macro, macro, macro, some, some, some, async (p, c, f, pp, pc, pf) => {
        const meal = { kcal: 0, proteinG: pp, carbsG: pc, fatG: pf };
        meal.kcal = energy(meal);
        fc.pre(meal.kcal > 50);
        const left = { kcal: p * 4 + c * 4 + f * 9, proteinG: p, carbsG: c, fatG: f };
        const scale = scaleFor(left, meal);
        for (const key of KEYS) {
          expect(Number.isFinite(scale[key])).toBe(true);
          expect(scale[key]).toBeGreaterThanOrEqual(0);
        }
        expect(scale.kcal).toBeGreaterThanOrEqual(LEAST - 1e-9);
        expect(scale.kcal).toBeLessThanOrEqual(MOST + 1e-9);
        const next = {
          kcal: 0,
          proteinG: pp * scale.proteinG,
          carbsG: pc * scale.carbsG,
          fatG: pf * scale.fatG,
        };
        if (pc + pf > 1) expect(energy(next)).toBeLessThanOrEqual(Math.max(meal.kcal * scale.kcal, pp * 4) + 0.01);
      }),
      { numRuns: 3000 },
    );
  });
});

describe('un día normal', () => {
  // Hombre de 90 kg que baja de peso: cuatro comidas.
  const day = context(profile({ method: 'mexican', knownText: '3040' }));
  const menu = buildDayMenu(day);
  const [breakfast, lunch, snack, dinner] = menu.meals;
  const after = (done: Done, over: Partial<MenuContext> = {}) => buildDayMenu({ ...day, ...over, done });

  test('sin nada distinto, el menú es el de siempre', () => {
    expect(after({ ate: {}, logged: {} })).toEqual(menu);
    expect(after({ ate: {}, logged: { desayuno: breakfast.macros } })).toEqual(menu);
  });

  test('algo grande en la comida: la tarde y la cena llevan menos, con su proteína', () => {
    const next = after(ate('comida', times(TACOS, 1.4)));
    expect(next.meals[0]).toEqual(breakfast);
    expect(next.meals[1]).toEqual(lunch);
    expect(next.meals[3].dishId).toBe(dinner.dishId);
    expect(next.meals[3].macros.kcal).toBeLessThan(dinner.macros.kcal * 0.9);
    expect(next.totals.proteinG).toBeGreaterThan(day.target.proteinG * 0.9);
    expect(next.rest?.map((r) => r.slot)).toEqual(['tarde', 'cena']);
    expect(next.rest?.find((r) => r.slot === 'cena')).toEqual({ slot: 'cena', before: dinner.macros, changed: true });
    // El total ya cuenta lo que de verdad comió.
    const total = breakfast.macros.kcal + TACOS.kcal * 1.4 + next.meals[2].macros.kcal + next.meals[3].macros.kcal;
    expect(next.totals.kcal).toBeCloseTo(total, 0);
  });

  test('si quedó parecido, no se mueve nada', () => {
    // Unas 130 kcal de más en 2,540: dentro del margen de siempre.
    const next = after(ate('comida', { ...lunch.macros, kcal: lunch.macros.kcal + 130 }));
    expect(next.meals).toEqual(menu.meals);
    expect(next.rest).toEqual([
      { slot: 'tarde', before: snack.macros, changed: false },
      { slot: 'cena', before: dinner.macros, changed: false },
    ]);
    expect(next.gap).toBeNull();
  });

  test('si solo faltó proteína, la cena lleva más proteína con casi las mismas calorías', () => {
    // También con las calorías clavadas en la meta: la proteína vale unas cuantas de más.
    for (const extra of [0, day.target.kcal - menu.totals.kcal]) {
      const next = after(ate('comida', { ...lunch.macros, kcal: lunch.macros.kcal + extra, proteinG: 8 }));
      expect(next.meals[3].macros.proteinG).toBeGreaterThan(dinner.macros.proteinG * 1.1);
      expect(next.meals[2].macros.proteinG).toBeGreaterThan(snack.macros.proteinG * 0.95);
      expect(Math.abs(next.totals.kcal - day.target.kcal)).toBeLessThan(day.target.kcal * 0.07);
    }
  });

  test('en cetogénica, lo que falta no lleva más carbohidrato por lo que comió fuera', async () => {
    const cases = (await fc.sample(ctxArb(['omnivore'], false), { numRuns: 400, seed: 5 })).filter((c) => c.answers.method === 'keto');
    expect(cases.length).toBeGreaterThan(20);
    for (const c of cases) {
      const base = buildDayMenu(c);
      const slot = base.meals[0].slot;
      const next = buildDayMenu({ ...c, done: ate(slot, NOTHING) });
      // 40 g al día es lo que el menú se permite.
      const carbs = next.meals.slice(1).reduce((sum, m) => sum + m.macros.carbsG, 0);
      expect(carbs).toBeLessThanOrEqual(41);
    }
  });

  test('no desayunó: lo que sigue sube, y no más de la mitad', () => {
    const next = after(ate('desayuno', NOTHING));
    expect(next.meals[1].macros.kcal).toBeGreaterThan(lunch.macros.kcal);
    for (const [i, meal] of menu.meals.entries()) {
      if (i > 0) expect(next.meals[i].macros.kcal).toBeLessThanOrEqual(meal.macros.kcal * MOST * 1.08);
    }
  });

  test('en la última comida ya no queda nada que acomodar', () => {
    const next = after(ate('cena', times(TACOS, 2)));
    expect(next.meals).toEqual(menu.meals);
    expect(next.rest).toEqual([]);
    expect(next.gap!.kcal).toBeLessThan(0);
  });

  test('lo ya registrado no se toca, aunque vaya después', () => {
    const next = after({ ate: { comida: times(TACOS, 1.4) }, logged: { tarde: snack.macros } });
    expect(next.meals[2]).toEqual(snack);
    expect(next.rest?.map((r) => r.slot)).toEqual(['cena']);
  });

  test('lo que ya había pasado sin registrarse se cuenta como venía', () => {
    const next = after({ ate: { desayuno: times(TACOS, 1.4) }, logged: {}, asPlanned: ['comida'] });
    expect(next.meals[1]).toEqual(lunch);
    expect(next.rest?.map((r) => r.slot)).toEqual(['tarde', 'cena']);
    expect(next.totals.kcal).toBeGreaterThan(TACOS.kcal * 1.4 + lunch.macros.kcal);
  });

  test('recortar no deja corta la proteína que ya alcanzaba', () => {
    // Cinco comidas y tacos en el desayuno: soltando la proteína, el día quedaba en 88 %.
    const c = context(profile({ meals: 5, method: 'mexican' }));
    const base = buildDayMenu(c);
    const next = buildDayMenu({ ...c, done: ate('desayuno', times(TACOS, 1.2)) });
    const total = base.totals.proteinG - base.meals[0].macros.proteinG + TACOS.proteinG * 1.2;
    expect(total).toBeGreaterThan(c.target.proteinG * 0.9);
    expect(next.rest!.some((r) => r.changed)).toBe(true);
    expect(next.totals.proteinG).toBeGreaterThan(c.target.proteinG * 0.9);
  });

  test('cuenta lo registrado con lo que de verdad llevaba', () => {
    const double = times(breakfast.macros, 2);
    const next = after({ ate: { comida: lunch.macros }, logged: { desayuno: double } });
    expect(next.totals.kcal).toBeCloseTo(double.kcal + lunch.macros.kcal + next.meals[2].macros.kcal + next.meals[3].macros.kcal, 0);
    expect(next.meals[3].macros.kcal).toBeLessThan(dinner.macros.kcal);
  });

  test('con dos comidas fuera, solo cambia lo que va después de la última', () => {
    const next = after({ ate: { desayuno: TACOS, comida: TACOS }, logged: {} });
    expect(next.meals.slice(0, 2)).toEqual(menu.meals.slice(0, 2));
    expect(next.rest?.map((r) => r.slot)).toEqual(['tarde', 'cena']);
  });

  test('con calma por salud no se recorta ni se aumenta nada', () => {
    const answers = { ...day.answers, gentle: true };
    const calm = context(answers);
    const usual = buildDayMenu(calm);
    for (const macros of [times(TACOS, 3), NOTHING]) {
      const next = buildDayMenu({ ...calm, done: ate('comida', macros) });
      expect(next.meals).toEqual(usual.meals);
      expect(next.rest!.every((r) => !r.changed)).toBe(true);
    }
  });

  test('«Otra opción» de una comida acomodada también sale acomodada', () => {
    const done = ate('comida', times(TACOS, 1.4));
    const [option] = dishOptions({ ...day, done }, 'cena');
    const plain = buildDayMenu({ ...day, overrides: { dishes: { cena: option.id } } });
    const next = after(done, { overrides: { dishes: { cena: option.id } } });
    expect(next.meals[3].dishId).toBe(option.id);
    expect(next.meals[3].macros.kcal).toBeLessThan(plain.meals[3].macros.kcal);
  });
});

describe('reglas con días inventados', () => {
  /** Lo que se comió fuera: de nada a 2,500 kcal, con cualquier reparto. */
  const eaten = fc
    .record({
      kcal: fc.oneof(fc.constant(0), fc.integer({ min: 60, max: 2500 })),
      protein: fc.double({ min: 0.05, max: 0.4, noNaN: true }),
      fat: fc.double({ min: 0.1, max: 0.6, noNaN: true }),
    })
    .map(({ kcal, protein, fat }) => ({
      kcal,
      proteinG: (kcal * protein) / 4,
      fatG: (kcal * fat) / 9,
      carbsG: (kcal * Math.max(0, 1 - protein - fat)) / 4,
    }));
  const cases = fc.record({
    day: ctxArb(ALL, true),
    macros: eaten,
    at: fc.nat(),
    logged: fc.nat(),
    byHand: fc.boolean(),
  });

  /** Los mismos días sirven para las tres reglas. */
  const days = fc.sample(cases, { numRuns: 900 }).then((list) =>
    list.map(({ day, macros, at, logged, byHand }) => {
      const ctx: MenuContext = byHand ? { ...day, answers: { ...day.answers, tracking: 'portions' } } : day;
      const base = buildDayMenu(ctx);
      const index = at % base.meals.length;
      const slot = base.meals[index].slot;
      // Una de cada dos veces, otra comida ya estaba registrada.
      const other = base.meals[logged % (base.meals.length * 2)];
      const done: Done = {
        ate: { [slot]: macros },
        logged: other && other.slot !== slot ? { [other.slot]: other.macros } : {},
      };
      return { ctx, base, index, done, next: buildDayMenu({ ...ctx, done }) };
    }),
  );

  test('las mismas comidas en otra cantidad; lo pasado y lo registrado, intacto', async () => {
    let changed = 0;
    for (const { base, index, done, next } of await days) {
      expect(next.meals).toHaveLength(base.meals.length);
      const pending = base.meals.filter((m, i) => i > index && !done.logged[m.slot]);
      expect(next.rest?.map((r) => r.slot)).toEqual(pending.map((m) => m.slot));
      next.meals.forEach((meal, i) => {
        const old = base.meals[i];
        const rest = next.rest!.find((r) => r.slot === meal.slot);
        if (!rest?.changed) {
          expect(meal).toEqual(old);
          return;
        }
        changed += 1;
        expect(rest.before).toEqual(old.macros);
        // Por un pellizco no se cambia.
        const share = (key: 'kcal' | 'proteinG') => Math.abs(meal.macros[key] / old.macros[key] - 1);
        expect(share('kcal') >= 0.05 || share('proteinG') >= 0.1).toBe(true);
        // Nada nuevo que comprar ni nada que desaparezca: cambia cuánto.
        const { items, macros: _macros, ...plate } = meal;
        expect(old).toMatchObject(plate);
        expect(items.map((item) => item.slug)).toEqual(old.items.map((item) => item.slug));
        for (const [j, item] of items.entries()) {
          if (item.role === 'vegetable' || item.role === 'extra') expect(item.grams).toBe(old.items[j].grams);
        }
      });
    }
    expect(changed).toBeGreaterThan(400);
  }, 60_000);

  test('acomodar siempre acerca el día a su meta', async () => {
    const miss = (total: NutritionTarget, { target }: MenuContext) =>
      Math.abs(target.kcal - total.kcal) / target.kcal + Math.max(0, 0.9 - total.proteinG / target.proteinG);
    for (const { ctx, base, done, next } of await days) {
      const real = (list: typeof base.meals, key: (typeof KEYS)[number]) =>
        list.reduce((total, m) => total + (done.ate[m.slot] ?? m.macros)[key], 0);
      const all = (list: typeof base.meals) =>
        Object.fromEntries(KEYS.map((key) => [key, real(list, key)])) as unknown as NutritionTarget;
      const [was, is] = [all(base.meals), all(next.meals)];
      for (const key of KEYS) expect(next.totals[key]).toBeCloseTo(is[key], 0);
      expect(next.gap === null).toBe(onTarget(next.totals, ctx.target));
      if (next.rest!.some((r) => r.changed)) expect(miss(is, ctx)).toBeLessThan(miss(was, ctx));
      else expect(is).toEqual(was);
      // Y no paga con la proteína del día: la que alcanzaba no baja de 86 %, y la que no, casi no baja.
      expect(is.proteinG).toBeGreaterThan(Math.min(was.proteinG * 0.95, ctx.target.proteinG * 0.86) - 1);
    }
  }, 60_000);

  test('ninguna baja de dos tercios ni sube más de la mitad', async () => {
    const ratios = (await days).flatMap(({ next }) =>
      next.rest!.filter((r) => r.changed).map((r) => {
        const now = next.meals.find((m) => m.slot === r.slot)!;
        return now.macros.kcal / r.before.kcal;
      }),
    );
    expect(ratios.filter((r) => r < 1).length).toBeGreaterThan(100);
    expect(ratios.filter((r) => r > 1).length).toBeGreaterThan(100);
    // El margen es de unas kcal: lo que da de sí una medida de cocina.
    expect(Math.min(...ratios)).toBeGreaterThan(LEAST - 0.02);
    expect(Math.max(...ratios)).toBeLessThan(MOST + 0.02);
  }, 60_000);

  test('si lo que sobra o falta cabe en lo que queda, el día cuadra', async () => {
    const room = (await days).filter(({ ctx, base, done, next }) => {
      const pending = next.rest!.reduce((sum, r) => sum + r.before.kcal, 0);
      const total = base.meals.reduce((sum, m) => sum + (done.ate[m.slot] ?? m.macros).kcal, 0);
      const factor = 1 + (ctx.target.kcal - total) / pending;
      return pending > 0 && Math.abs(total - ctx.target.kcal) > ctx.target.kcal * 0.07 && factor > 0.72 && factor < 1.35;
    });
    const near = room.filter(({ ctx, next }) => Math.abs(next.totals.kcal - ctx.target.kcal) <= ctx.target.kcal * 0.07);
    process.stderr.write(`CUADRA ${near.length} de ${room.length} ${(near.length / room.length).toFixed(3)}\n`);
    expect(room.length).toBeGreaterThan(60);
    expect(near.length / room.length).toBeGreaterThan(0.8);
  }, 60_000);

  test('cuando sobra o falta de verdad, casi siempre algo se mueve', async () => {
    const off = (await days).filter(({ ctx, base, done, next }) => {
      const total = base.meals.reduce((sum, m) => sum + (done.ate[m.slot] ?? m.macros).kcal, 0);
      return next.rest!.length > 0 && Math.abs(total - ctx.target.kcal) > ctx.target.kcal * 0.15;
    });
    const moved = off.filter(({ next }) => next.rest!.some((r) => r.changed));
    expect(off.length).toBeGreaterThan(200);
    expect(moved.length / off.length).toBeGreaterThan(0.9);
  }, 60_000);
});
