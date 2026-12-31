/** Cuestionario, evidencia, alimentos y textos del plan de alimentación. Sin red. */
import { describe, expect, test } from 'vitest';
import * as fc from 'fast-check';
import foodsUsda from '../data/foods-usda.json';
import { DISHES, type MealKind } from '../lib/nutriplan/dishes';
import { goalAdvice } from '../lib/nutriplan/body';
import { fromAnswers, readNumber, stepsFor, toAnswers, type Draft } from '../lib/nutriplan/draft';
import { REST_REASONS } from '../lib/nutriplan/ate';
import { NUTRI_EVIDENCE } from '../lib/nutriplan/evidence';
import { METHODS } from '../lib/nutriplan/methods';
import { buildNutriPlan, macrosFor, startError } from '../lib/nutriplan/plan';
import { fits, POOL, POOL_BY_SLUG } from '../lib/nutriplan/pool';
import { supplementAdvice } from '../lib/nutriplan/reasons';
import { WATER_REASON } from '../lib/nutriplan/review';
import { FOOD_HELP, SAFETY_ITEMS, SCOFF_NOTE, START_ERRORS } from '../lib/nutriplan/safety';
import type { Allergen, Diet, Measured, NutriEvidenceId } from '../lib/nutriplan/types';
import { WAITS } from '../lib/weekly/join';
import { TODAY, person, lifts, some, profile, RUNS, days, allTexts, forAll } from './nutriplan-profiles';

// ------------------------------------------------------------ Cuestionario

describe('cuestionario', () => {
  const ids = (draft: Draft) => stepsFor(draft).map((s) => s.id);

  test('muestra y oculta preguntas según las respuestas', () => {
    expect(ids({ goal: 'lose' })).toEqual(expect.arrayContaining(['goal-weight', 'pace', 'dieted', 'meet']));
    expect(ids({ goal: 'maintain' })).not.toContain('goal-weight');
    expect(ids({ goal: 'maintain' })).not.toContain('pace');
    expect(ids({ goal: 'gain' })).not.toContain('meet');
    expect(ids({ goal: 'gain' })).not.toContain('dieted');
    for (const step of ['training-minutes', 'train-time', 'day-pattern'] as const) {
      expect(ids({ trainingDays: 0 })).not.toContain(step);
      expect(ids({ trainingDays: 3 })).toContain(step);
    }
    expect(ids({ trainingDays: 7 })).not.toContain('day-pattern');
    expect(ids({ method: 'keto', trainingDays: 3 })).not.toContain('day-pattern');
    expect(ids({ counting: 'yes' })).not.toContain('tracking');
    expect(ids({ caffeine: 'none' })).not.toContain('bedtime');
    expect(ids({ caffeine: 'some' })).toContain('bedtime');
    expect(ids({})[0]).toBe('goal');
    expect(ids({}).at(-1)).toBe('plan');
  });

  test('ida y vuelta conserva todo menos lo de salud', async () => {
    await fc.assert(
      fc.asyncProperty(profile, async (a) => {
        expect(toAnswers(fromAnswers(a))).toEqual({ ...a, gentle: false, lowSodium: false });
      }),
      RUNS,
    );
  });

  test('detalles del borrador', () => {
    expect(toAnswers({ diet: 'vegan', method: 'keto' }).method).toBe('flexible');
    expect(toAnswers({ diet: 'vegan', method: 'low-carb' }).method).toBe('flexible');
    expect(readNumber('82,5')).toBe(82.5);
    expect(readNumber(' ')).toBeNull();
    expect(readNumber('abc')).toBeNull();
    expect(startError(toAnswers({}))).toBe('under_age');
  });
});

// ------------------------------------------------------------- Integridad

/** Un gasto medido cualquiera, para que salga su porqué. */
const MEASURED: Measured = {
  maintenance: 2500,
  errorKcal: 150,
  meanKcal: 2200,
  weeklyChangeKg: -0.27,
  days: 28,
  loggedDays: 25,
  weighIns: 14,
};

describe('evidencia, alimentos y platillos', () => {
  test('todo id citado existe, toda referencia se usa y las url son únicas', async () => {
    const used = new Set<NutriEvidenceId>([...FOOD_HELP.evidence, ...SCOFF_NOTE.evidence]);
    const add = (items: { evidence: NutriEvidenceId[] }[]) =>
      items.forEach((item) => item.evidence.forEach((id) => used.add(id)));
    add(Object.values(METHODS));
    add([...SAFETY_ITEMS]);
    add(REST_REASONS);
    add(Object.values(WAITS));
    add([WATER_REASON]);
    add(Object.values(START_ERRORS));
    await forAll((_a, plan) => add([...plan.reasons, ...plan.tips, ...plan.supplements]));
    for (const a of await fc.sample(profile, { numRuns: 300 })) {
      add(buildNutriPlan(a, { today: TODAY, measured: MEASURED }).reasons);
    }
    // Lo que solo sale con la grasa medida: su porqué y la meta recomendada.
    const lean = person({ goal: 'lose', heightCm: 170, weightKg: 80, fat: { pct: 12, from: 'tape', atKg: 80 } });
    add(buildNutriPlan(lean, { today: TODAY }).reasons);
    add([goalAdvice(lean)!]);
    const known = Object.keys(NUTRI_EVIDENCE) as NutriEvidenceId[];
    expect([...used].filter((id) => !known.includes(id))).toEqual([]);
    expect(known.filter((id) => !used.has(id))).toEqual([]);
    const urls = Object.values(NUTRI_EVIDENCE).map((e) => e.url);
    expect(new Set(urls).size).toBe(urls.length);
    expect(urls.filter((u) => !u.startsWith('https://'))).toEqual([]);
  });

  test('los alimentos existen y «salty» coincide con el sodio', () => {
    const library = new Map(foodsUsda.map((f) => [f.slug, f]));
    expect(DISHES.flatMap((d) => d.slots.flatMap((s) => s.foods)).filter((slug) => !POOL_BY_SLUG.has(slug))).toEqual([]);
    expect(POOL.filter((f) => !library.has(f.slug)).map((f) => f.slug)).toEqual([]);
    expect(new Set(POOL.map((f) => f.slug)).size).toBe(POOL.length);
    const small = ['tostada-maiz', 'pan-integral', 'pan-arabe-integral', 'hummus'];
    const wrong = POOL.filter((f) => !small.includes(f.slug))
      .filter((f) => Boolean(f.salty) !== (library.get(f.slug)?.micronutrients.sodium_mg ?? 0) >= 400)
      .map((f) => `${f.slug}: salty=${Boolean(f.salty)}, sodio=${library.get(f.slug)?.micronutrients.sodium_mg}`);
    expect(wrong).toEqual([]);
  });

  const KINDS: MealKind[] = ['breakfast', 'lunch', 'dinner', 'snack'];
  const WITHOUT: Allergen[][] = [[], ['gluten'], ['milk', 'lactose'], ['egg'], ['soy']];
  const possible = (diet: Diet, allergens: Allergen[], kind: MealKind, keto = false) =>
    DISHES.some(
      (dish) =>
        dish.at.includes(kind) &&
        // Sin cocinar se puede relajar un nivel: también lo rápido.
        dish.prep !== 'cook' &&
        (!keto || dish.suits.includes('keto')) &&
        dish.slots.every(
          (slot) => slot.optional || slot.foods.some((slug) => fits(POOL_BY_SLUG.get(slug)!, diet, allergens)),
        ),
    );

  test('hay platillo sin guisar para cada dieta, alergia y comida', () => {
    const missing: string[] = [];
    for (const diet of ['omnivore', 'pescatarian', 'vegetarian', 'vegan'] as const)
      for (const allergens of WITHOUT)
        for (const kind of KINDS)
          if (!possible(diet, allergens, kind)) missing.push(`${diet} sin ${allergens} en ${kind}`);
    expect(missing).toEqual([]);
  });

  test('la cetogénica también tiene platillo en cada comida', () => {
    const missing: string[] = [];
    for (const diet of ['omnivore', 'pescatarian'] as const)
      for (const allergens of WITHOUT)
        for (const kind of KINDS)
          if (!possible(diet, allergens, kind, true)) missing.push(`${diet} sin ${allergens} en ${kind}`);
    expect(missing).toEqual([]);
  });
});

// ----------------------------------------------------------------- Textos

describe('textos', () => {
  test('sin números: ni calorías ni gramos de macros en porqués, consejos y avisos', async () => {
    let seen = 0;
    await fc.assert(
      fc.asyncProperty(profile, async (person) => {
        const a = { ...person, tracking: 'portions' as const, knownMaintenance: null };
        const plan = buildNutriPlan(a, { today: TODAY });
        const texts = [
          ...plan.reasons.flatMap((r) => [r.title, r.text]),
          ...plan.tips.flatMap((r) => [r.title, r.text]),
          ...plan.warnings,
          ...plan.supplements.filter((s) => s.id === 'protein-powder').map((s) => s.text),
        ];
        for (const text of texts) {
          seen += 1;
          expect(text).not.toMatch(/kcal|\d+ g\b|\d calor/i);
        }
      }),
      { numRuns: 800, seed: 83 },
    );
    expect(seen).toBeGreaterThan(5000);
  });

  test('sin undefined, NaN, null, dobles espacios ni decimales de más', async () => {
    await fc.assert(
      fc.asyncProperty(profile, fc.boolean(), async (a, measured) => {
        const plan = buildNutriPlan(a, { today: TODAY, measured: measured ? MEASURED : null });
        for (const text of allTexts(plan)) {
          expect(text).not.toMatch(/undefined|NaN|\bnull\b|Infinity| {2}|\d\.\d{3}/);
        }
      }),
      RUNS,
    );
  });

  test('la hora del café está bien escrita', () => {
    for (const bedtime of [21, 22, 23, 24, 25] as const) {
      const a = person({ ...lifts, caffeine: 'some', bedtime });
      const caffeine = supplementAdvice(a, macrosFor(a, 2500)).find((s) => s.id === 'caffeine')!;
      expect(caffeine.text).not.toMatch(/las 1 /);
    }
  });

  test('el rango de cafeína va de menor a mayor con cualquier peso que se acepta', () => {
    for (let weightKg = 35; weightKg <= 250; weightKg += 5) {
      const a = person({ ...lifts, caffeine: 'some', heightCm: 200, weightKg });
      const caffeine = supplementAdvice(a, macrosFor(a, 2500)).find((s) => s.id === 'caffeine')!;
      const [, low, high] = caffeine.text.match(/(\d+)–(\d+) mg/)!;
      expect(Number(low), `${weightKg} kg: ${low}–${high} mg`).toBeLessThanOrEqual(Number(high));
    }
  });

  test('el aviso del mínimo dice la meta que de verdad quedó', () => {
    // 753.07 − 974.7 + 942.5 + 606.3 = 1327 de gasto: la meta no puede ser 1,500.
    // Con IMC 20.5: debajo de 20 ya no hay plan para bajar.
    const a = person({ age: 90, heightCm: 145, weightKg: 43, goal: 'lose' });
    const plan = buildNutriPlan(a, { today: TODAY });
    const said = plan.warnings.join(' ').match(/Dejé tu meta en ([\d,]+) kcal/);
    if (said) {
      expect(Math.abs(Number(said[1].replace(',', '')) - plan.targets.default.kcal)).toBeLessThanOrEqual(25);
    }
  });
});
