/** Grasa corporal y peso de los últimos 3 meses: cuentas a mano y reglas sobre miles de perfiles. */
import * as fc from 'fast-check';
import { describe, expect, test } from 'vitest';
import { answeredSteps } from '../lib/ai/understood';
import {
  fatLevel,
  fatPctNow,
  goalAdvice,
  leanKg,
  leanShift,
  tapePct,
  tooLeanToLose,
  usualLeanKg,
} from '../lib/nutriplan/body';
import { fromAnswers, stepsFor, toAnswers, type Draft } from '../lib/nutriplan/draft';
import { activityOf, formulaMaintenance } from '../lib/nutriplan/energy';
import {
  buildNutriPlan,
  caloriesFor,
  describePlan,
  paceBlock,
  referenceWeight,
  startError,
  startState,
} from '../lib/nutriplan/plan';
import { reviewNutrition, type NutriReviewData } from '../lib/nutriplan/review';
import type { FatMeasure, NutriAnswers } from '../lib/nutriplan/types';
import { nutriAnswersSchema } from '../lib/validation/nutriplan';
import { addDays } from '../lib/stats/calendar';
import { TODAY, person, profile, rawProfile, RUNS, allTexts } from './nutriplan-profiles';

const measure = (pct: number, from: FatMeasure['from'] = 'scan', atKg = 80): FatMeasure => ({ pct, from, atKg });
/** Como sale del cuestionario: el nivel va con la medición. */
const measured = (pct: number, over: Partial<NutriAnswers> = {}, from: FatMeasure['from'] = 'scan') => {
  const a = person({ heightCm: 170, weightKg: 80, ...over });
  return { ...a, fat: measure(pct, from, a.weightKg), bodyFat: fatLevel(a.sex, pct) };
};

describe('cuentas a mano', () => {
  test('masa magra usual', () => {
    expect(usualLeanKg(person({ heightCm: 170, weightKg: 80 }))).toBeCloseTo(58.6, 1);
    expect(usualLeanKg(person({ sex: 'female', heightCm: 160, weightKg: 70 }))).toBeCloseTo(42.0, 1);
    expect(usualLeanKg(person({ heightCm: 180, weightKg: 80 }))).toBeCloseTo(61.7, 1);
  });

  test.each([
    [10, 'scan', 452],
    [10, 'tape', 316],
    [10, 'device', 316],
    [35, 'scan', -222],
    [35, 'tape', -155],
  ] as const)('%s %% medido con %s mueve el gasto %s kcal', (pct, from, kcal) => {
    const a = measured(pct, {}, from);
    expect(Math.abs(22 * 1.53 * leanShift(a) - kcal)).toBeLessThanOrEqual(1);
    const moved = formulaMaintenance(a, 1.53) - formulaMaintenance({ ...a, fat: null }, 1.53);
    expect(Math.abs(moved - kcal)).toBeLessThanOrEqual(10);
  });

  test('cinta', () => {
    const man = { heightCm: 170, hipCm: null };
    expect(tapePct('male', { ...man, waistCm: 80, neckCm: 40 })).toBe(11.9);
    expect(tapePct('male', { ...man, waistCm: 100, neckCm: 38 })).toBe(28.2);
    const woman = { heightCm: 160, waistCm: 75, hipCm: 100, neckCm: 33 };
    expect(tapePct('female', woman)).toBe(31);
    expect(tapePct('female', { ...woman, hipCm: null })).toBeNull();
    expect(tapePct('unspecified', { ...woman, hipCm: null })).toBeNull();
    expect(tapePct('male', { ...man, waistCm: 40, neckCm: 40 })).toBeNull();
    // Menos de 4 % no se cree.
    expect(tapePct('male', { ...man, waistCm: 55, neckCm: 40 })).toBeNull();
  });

  test('al cambiar de peso, un cuarto del cambio es masa magra', () => {
    const a = { ...measured(20), weightKg: 72 };
    expect(leanKg(a)).toBeCloseTo(64 - 2, 6);
    expect(fatPctNow(a)).toBe(13.9);
    // Nunca más que el 97 % del peso.
    expect(leanKg({ ...a, weightKg: 40, fat: measure(4) })).toBeCloseTo(38.8, 6);
    expect(leanKg(person())).toBeNull();
    expect(leanShift(person())).toBe(0);
  });

  test('cortes por sexo', () => {
    expect([14.9, 15, 25].map((p) => fatLevel('male', p))).toEqual(['lean', 'average', 'high']);
    expect([22.9, 23, 33].map((p) => fatLevel('female', p))).toEqual(['lean', 'average', 'high']);
    expect([18.9, 19, 29].map((p) => fatLevel('unspecified', p))).toEqual(['lean', 'average', 'high']);
    expect(tooLeanToLose(measured(7.9))).toBe(true);
    expect(tooLeanToLose(measured(8))).toBe(false);
  });

  test('peso de referencia para la proteína', () => {
    // 64 de masa magra / 0.75 = 85.3: manda su peso.
    expect(referenceWeight(measured(20))).toBe(80);
    // 52 / 0.75 = 69.3
    expect(referenceWeight(measured(35))).toBeCloseTo(69.33, 2);
    expect(referenceWeight(measured(35, { sex: 'female' }))).toBeCloseTo(52 / 0.68, 2);
    // Sin medir, como antes: IMC 30.
    expect(referenceWeight(person({ heightCm: 170, weightKg: 100 }))).toBeCloseTo(86.7, 1);
  });
});

describe('frenos para bajar', () => {
  const lose = { goal: 'lose' } as const;

  test('muy delgada no baja; recomponer va sin recorte', () => {
    // 57 kg con 1.70 m: IMC 19.7
    const slim = person({ ...lose, heightCm: 170, weightKg: 57 });
    expect(startError(slim)).toBe('thin');
    expect(startError(measured(7, lose))).toBe('thin');
    expect(startError(person({ ...lose, goalWeightKg: 64 }))).toBe('goal_too_low'); // IMC 19.8
    for (const a of [{ ...slim, goal: 'recomp' as const }, measured(7, { goal: 'recomp' })]) {
      expect(startError(a)).toBeNull();
      expect(caloriesFor(a, 2500, 'formula')).toEqual({ kcal: 2500, atFloor: false });
      const plan = buildNutriPlan(a, { today: TODAY });
      expect(plan.weeklyChangeKg).toBe(0);
      expect(allTexts(plan).join(' ')).toContain('no conviene recortar');
      expect(allTexts(plan).join(' ')).not.toMatch(/0 kcal menos|comer menos de lo que gastas/);
      expect(allTexts(buildNutriPlan({ ...a, tracking: 'portions' }, { today: TODAY })).join(' ')).not.toContain(
        'un poco menos',
      );
    }
  });

  test('con la grasa medida, el IMC ya no decide si le queda poca', () => {
    const a = person({ ...lose, heightCm: 170, weightKg: 64 }); // IMC 22.1
    expect(paceBlock(a, 'fast')).toMatch(/poca grasa/);
    expect(paceBlock(measured(28, { ...lose, weightKg: 64 }), 'fast')).toBeNull();
    expect(paceBlock(measured(12, { ...lose, weightKg: 64 }), 'fast')).toMatch(/poca grasa/);
  });

  function review(a: NutriAnswers, weightKg: number, onBreak = false): NutriReviewData {
    const plan = buildNutriPlan(a, { today: TODAY });
    return {
      week: 5,
      today: TODAY,
      startedOn: addDays(TODAY, -35),
      answers: a,
      state: {
        ...startState(plan, addDays(TODAY, -35)),
        ...(onBreak && { break: { until: TODAY, resume: plan.targets } }),
      },
      targets: plan.targets,
      intake: [],
      weights: [{ logDate: TODAY, weightKg }],
      previous: null,
      lastOn: addDays(TODAY, -7),
      current: {
        adherence: 'most',
        hunger: 'ok',
        energy: 'good',
        strength: 'same',
        obstacle: 'none',
        waterShift: false,
        signs: [],
      },
    };
  }

  test.each([false, true])('en la revisión propone mantenerse, sin obligar (en descanso: %s)', (onBreak) => {
    // 57.5 kg con 1.70 m: IMC 19.9
    const list = reviewNutrition(review(person({ ...lose, heightCm: 170, weightKg: 62 }), 57.5, onBreak));
    const found = list.find((s) => s.kind === 'maintain');
    expect(found?.reason.title).toBe('Hasta aquí conviene bajar');
    expect(found).not.toHaveProperty('required');
    expect(list.map((s) => s.kind)).not.toContain('resume');
  });

  test('por grasa: la medida se ajusta con el peso de hoy', () => {
    // 80 kg con 12 %; a 72 kg quedan 68.4 de magra: 5 %.
    const list = reviewNutrition(review(measured(12, lose), 72));
    expect(list.some((s) => s.reason.title === 'Hasta aquí conviene bajar')).toBe(true);
    expect(reviewNutrition(review(measured(30, lose), 72)).some((s) => s.kind === 'maintain')).toBe(false);
  });
});

describe('meta recomendada', () => {
  const advice = (pct: number, over: Partial<NutriAnswers>) => goalAdvice(measured(pct, over));

  test('el mismo cuerpo en la báscula, otro consejo y otro gasto', () => {
    const [lean, soft] = [measured(10, { goal: 'lose' }), measured(35, { goal: 'lose' })];
    const spend = (a: NutriAnswers) => formulaMaintenance(a, activityOf(a).pal);
    expect(spend(lean)).toBeGreaterThan(spend(soft));
    expect(goalAdvice(lean)).toMatchObject({ goal: 'gain', required: false });
    expect(goalAdvice(lean)!.text).toMatch(/10 %/);
    expect(goalAdvice(lean)!.text).toMatch(/tu peso sale «alto» por el músculo, no por grasa/);
    expect(goalAdvice(lean)!.evidence).toContain('ode-2007');
    expect(goalAdvice(soft)).toBeNull();
  });

  test('cada caso, en orden', () => {
    expect(advice(7, { goal: 'lose' })).toMatchObject({ goal: 'gain', required: true });
    expect(advice(7, { goal: 'recomp' })).toMatchObject({ goal: 'gain', required: false });
    expect(advice(20, { goal: 'lose', experience: 'new' })).toMatchObject({ goal: 'recomp' });
    expect(advice(20, { goal: 'lose', experience: 'mid' })).toBeNull();
    expect(advice(30, { goal: 'gain', experience: 'none' })).toMatchObject({ goal: 'recomp' });
    expect(advice(30, { goal: 'gain', experience: 'advanced' })).toMatchObject({ goal: 'lose' });
    expect(advice(30, { goal: 'maintain' })).toBeNull();
    expect(goalAdvice(person({ goal: 'lose', bodyFat: 'unknown' }))).toBeNull();
    expect(goalAdvice(person({ goal: 'lose', bodyFat: 'lean' }))!.text).not.toMatch(/%/);
    expect(goalAdvice(toAnswers({ goal: 'lose' }))).toBeNull();
  });
});

// ---------------------------------------------------------- Propiedades

const fatArb = fc.record({
  pct: fc.integer({ min: 40, max: 650 }).map((n) => n / 10),
  from: fc.constantFrom<FatMeasure['from']>('scan', 'device', 'tape'),
});
/** Perfiles con la grasa medida el día del plan. */
const withFat = fc.tuple(profile, fatArb).map(([a, f]): NutriAnswers => ({
  ...a,
  fat: { ...f, atKg: a.weightKg },
  bodyFat: fatLevel(a.sex, f.pct),
}));

describe('reglas sobre miles de perfiles', () => {
  test('a más grasa, el gasto nunca sube; el ajuste nunca pasa de 20 %', () => {
    fc.assert(
      fc.property(withFat, fc.integer({ min: 1, max: 300 }), (a, more) => {
        const { pal } = activityOf(a);
        const fatter = { ...a, fat: { ...a.fat!, pct: a.fat!.pct + more / 10 } };
        const plain = formulaMaintenance({ ...a, fat: null }, pal);
        expect(formulaMaintenance(fatter, pal)).toBeLessThanOrEqual(formulaMaintenance(a, pal));
        // Los dos gastos van redondeados a decenas.
        expect(Math.abs(formulaMaintenance(a, pal) - plain)).toBeLessThanOrEqual(0.2 * plain + 10);
      }),
      RUNS,
    );
  });

  test('nadie con IMC menor de 20 obtiene un plan para bajar', () => {
    fc.assert(
      fc.property(rawProfile, fc.integer({ min: 140, max: 199 }), (r, bmi10) => {
        const a = person({ goal: 'lose', sex: r.sex, heightCm: r.heightCm, weightKg: (bmi10 / 10) * (r.heightCm / 100) ** 2 });
        expect(startError(a)).not.toBeNull();
      }),
      RUNS,
    );
  });

  test('nunca se aconseja bajar a alguien con poca grasa o delgada, y el consejo no da vueltas', () => {
    let seen = 0;
    fc.assert(
      fc.property(fc.oneof(profile, withFat), (a) => {
        const first = goalAdvice(a);
        if (!first) return;
        seen += 1;
        const thin = a.weightKg / (a.heightCm / 100) ** 2 < 20;
        const lean = a.fat ? fatLevel(a.sex, fatPctNow(a)!) === 'lean' : a.bodyFat === 'lean';
        if (thin || lean) expect(first.goal).toBe('gain');
        expect(goalAdvice({ ...a, goal: first.goal, goalWeightKg: null })).toBeNull();
        expect(first.text).not.toMatch(/kcal|calor|undefined|NaN| {2}/);
      }),
      RUNS,
    );
    expect(seen).toBeGreaterThan(300);
  });

  test('con grasa medida el plan se arma, cumple el esquema y sus textos salen limpios', () => {
    fc.assert(
      fc.property(withFat, (a) => {
        fc.pre(startError(a) === null);
        const plan = buildNutriPlan(a, { today: TODAY });
        for (const text of allTexts(plan)) expect(text).not.toMatch(/undefined|NaN|\bnull\b|Infinity| {2}|\d\.\d{3}/);
        if (a.tracking === 'portions') expect(plan.reasons.map((r) => r.text).join(' ')).not.toMatch(/kcal/);
      }),
      { numRuns: 500, seed: 83 },
    );
  });
});

describe('porqué del gasto', () => {
  const why = (a: NutriAnswers) => buildNutriPlan(a, { today: TODAY }).reasons[0];

  test('explica el músculo de más o de menos', () => {
    const lean = why(measured(10, {}, 'tape'));
    expect(lean.text).toMatch(/más músculo.*unas [\d,]+ kcal más.*tu peso lo corregirá/);
    expect(lean.evidence).toEqual(expect.arrayContaining(['cunningham-1980', 'potter-2022', 'tinsley-2019']));
    const soft = why(measured(35));
    expect(soft.text).toMatch(/menos músculo.*kcal menos/);
    expect(soft.text).not.toMatch(/corregirá/);
    expect(soft.evidence).not.toContain('potter-2022');
    expect(why(person()).text).not.toMatch(/músculo que lo usual/);
    // Con 26.7 % es lo usual: no hay nada que explicar.
    expect(why(measured(26.7)).text).not.toMatch(/músculo que lo usual/);
  });

  test('un plan en marcha lo explica igual', () => {
    const a = measured(10);
    const plan = buildNutriPlan(a, { today: TODAY });
    expect(describePlan(a, startState(plan, TODAY), plan.targets, TODAY).reasons[0]).toEqual(plan.reasons[0]);
  });
});

describe('borrador', () => {
  const base: Draft = { goal: 'lose', sex: 'male', ageText: '30', heightText: '170', weightText: '80' };

  test('grasa que ya sabe, con cinta o a ojo', () => {
    const known = toAnswers({ ...base, fatMode: 'known', fatPctText: '12,5', fatFrom: 'scan', bodyFat: 'high' });
    expect(known).toMatchObject({ fat: { pct: 12.5, from: 'scan', atKg: 80 }, bodyFat: 'lean' });
    expect(toAnswers({ ...base, fatMode: 'known', fatPctText: '12' }).fat).toBeNull();
    expect(toAnswers({ ...base, fatMode: 'known', fatPctText: '70', fatFrom: 'scan' }).fat).toBeNull();
    const tape = toAnswers({ ...base, fatMode: 'tape', waistText: '100', neckText: '38' });
    expect(tape).toMatchObject({ fat: { pct: 28.2, from: 'tape', atKg: 80 }, bodyFat: 'high' });
    expect(toAnswers({ ...base, fatMode: 'tape', waistText: '100', neckText: '10' }).fat).toBeNull();
    const eye = toAnswers({ ...base, fatMode: 'eye', fatPctText: '10', fatFrom: 'scan', bodyFat: 'average' });
    expect(eye).toMatchObject({ fat: null, bodyFat: 'average' });
    expect(fromAnswers(known)).not.toHaveProperty('fat');
    expect(fromAnswers(known).bodyFat).toBe('lean');
  });

  test.each([
    ['down', '4', 2840],
    ['up', '4', 2160],
    ['same', '4', 2500],
    ['unknown', '', 2500],
    // Si cambió y no dice cuánto, lo que comía no es su mantenimiento.
    ['down', '', null],
    ['up', '40', null],
  ] as const)('comía 2500 y su peso: %s %s kg', (trend, trendKgText, expected) => {
    expect(toAnswers({ ...base, knownText: '2500', trend, trendKgText }).knownMaintenance).toBe(expected);
  });

  test('orden de las preguntas del cuerpo', () => {
    const body = (draft: Draft) => stepsFor(draft).filter((s) => s.section === 'body').map((s) => s.id);
    expect(body(base)).toEqual(['body', 'weight-trend', 'experience', 'body-fat', 'goal-weight', 'meet']);
    expect(body({ ...base, bodyFat: 'lean' })).toContain('goal-advice');
    expect(body({ ...base, bodyFat: 'lean' }).indexOf('goal-advice')).toBe(4);
  });

  test('la grasa se pregunta aunque su caso hable de su cuerpo', () => {
    const item = { field: 'bodyFat', step: 'body-fat', label: '', said: '', value: 'lean', always: false };
    expect(answeredSteps([item])).toEqual([]);
  });
});

test('el esquema acepta respuestas viejas sin grasa, y las nuevas con límites', () => {
  const { fat: _fat, ...old } = toAnswers({ ageText: '30', heightText: '170', weightText: '80' });
  const ok = (value: unknown) => nutriAnswersSchema.safeParse(value).success;
  expect(ok(old)).toBe(true);
  expect(ok({ ...old, fat: null })).toBe(true);
  expect(ok({ ...old, fat: measure(12) })).toBe(true);
  expect(ok({ ...old, fat: measure(70) })).toBe(false);
  expect(ok({ ...old, fat: { ...measure(12), waistCm: 80 } })).toBe(false);
});

test('si su peso cambió y no sabe cuánto, no se le preguntan sus calorías', () => {
  const asks = (over: Draft) => stepsFor(over).some((s) => s.id === 'known');
  expect(asks({ trend: 'same' })).toBe(true);
  expect(asks({ trend: 'unknown' })).toBe(true);
  expect(asks({ trend: 'down' })).toBe(false);
  expect(asks({ trend: 'up', trendKgText: 'x' })).toBe(false);
  expect(asks({ trend: 'up', trendKgText: '2,5' })).toBe(true);
  expect(asks({ trend: 'up', trendKgText: '2,5', counting: 'yes' })).toBe(false);
});
