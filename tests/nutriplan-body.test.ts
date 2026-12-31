/** Grasa corporal y peso de los últimos 3 meses: cuentas a mano y reglas sobre miles de perfiles. */
import * as fc from 'fast-check';
import { describe, expect, test } from 'vitest';
import { answeredSteps } from '../lib/ai/understood';
import {
  atWeight,
  checkedFat,
  fatLevel,
  fatPctNow,
  goalAdvice,
  leanKg,
  leanShift,
  tapePct,
  tooLeanToLose,
  tooThinToLose,
  usualLeanKg,
} from '../lib/nutriplan/body';
import { fromAnswers, stepsFor, toAnswers, type Draft } from '../lib/nutriplan/draft';
import { applyNutriSuggestions } from '../lib/nutriplan/apply';
import { activityOf, energyOf, formulaMaintenance } from '../lib/nutriplan/energy';
import {
  buildNutriPlan,
  caloriesFor,
  describePlan,
  KCAL_FLOOR,
  paceBlock,
  referenceWeight,
  safePace,
  startError,
  startState,
  targetsFor,
} from '../lib/nutriplan/plan';
import { reviewNutrition, type NutriReviewData } from '../lib/nutriplan/review';
import type { FatMeasure, NutriAnswers, NutriSuggestion } from '../lib/nutriplan/types';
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
    expect(tooLeanToLose(measured(15.9, { sex: 'female' }))).toBe(true);
    expect(tooLeanToLose(measured(16, { sex: 'female' }))).toBe(false);
    expect(tooLeanToLose(measured(11.9, { sex: 'unspecified' }))).toBe(true);
    expect(tooLeanToLose(measured(12, { sex: 'unspecified' }))).toBe(false);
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

  test('rápido pide grasa de sobra y no estar ya en un peso normal bajo', () => {
    const pace = (pct: number, weightKg: number) => paceBlock(measured(pct, { ...lose, weightKg }), 'fast');
    expect(pace(28, 80)).toBeNull(); // IMC 27.7
    expect(pace(12, 80)).toMatch(/poca grasa/);
    // La medida falla unos puntos: 17 % todavía es poca.
    expect(pace(17, 80)).toMatch(/poca grasa/);
    expect(pace(28, 64)).toMatch(/poca grasa/); // IMC 22.1
  });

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

describe('lo que pasa después de empezar', () => {
  const lose = { goal: 'lose' } as const;
  const week = (a: NutriAnswers, weightKg: number, over: object = {}) => {
    const data = review(a, weightKg);
    return { ...data, current: { ...data.current, ...over } };
  };

  test('quien no quiso mantenerse sigue protegida: le sube comida, y nunca se la baja', () => {
    // IMC 19.9, menos fuerza y poca energía.
    const slim = person({ ...lose, heightCm: 170, weightKg: 62 });
    const weak = reviewNutrition(week(slim, 57.5, { strength: 'down', energy: 'poor' }));
    const up = weak.find((s) => 'toKcal' in s)!;
    expect(up.kind).toBe('calories');
    expect('toKcal' in up && up.toKcal).toBeGreaterThan(review(slim, 57.5).targets.default.kcal);
    const calm = reviewNutrition(week(slim, 57.5));
    expect(calm.some((s) => 'toKcal' in s && s.toKcal < review(slim, 57.5).targets.default.kcal)).toBe(false);
  });

  test('el nivel de grasa se pone al día con el peso', () => {
    const a = measured(25, { ...lose, pace: 'fast', weightKg: 84 });
    expect(a.bodyFat).toBe('high');
    // 63 kg de magra: a 74.5 kg quedan 60.6 (18.6 %); a 69 kg, 59.3 (14.1 %).
    expect(atWeight(a, 74.5).bodyFat).toBe('average');
    expect(atWeight(a, 69).bodyFat).toBe('lean');
    // Con 2900 de gasto, ya no se le recorta como el primer día.
    expect(2900 - caloriesFor(atWeight(a, 84), 2900).kcal).toBeGreaterThan(600);
    // 14.1 % está entre poca y normal: 2900 × 17 % × 0.74.
    expect(2900 - caloriesFor(atWeight(a, 69), 2900).kcal).toBe(360);
    expect(atWeight(person({ bodyFat: 'high' }), 60).bodyFat).toBe('high');
    // Al aceptar algo en la revisión, queda guardado.
    const data = review(a, 69);
    const tracking = { id: 'tracking', kind: 'tracking', tracking: 'protein', title: '', reason: { title: '', text: '', evidence: [] } } as NutriSuggestion;
    expect(applyNutriSuggestions(data, [tracking], ['tracking']).answers).toMatchObject({ weightKg: 69, bodyFat: 'lean' });
  });

  test('un plan viejo para recomponer con recorte no dice que come lo que gasta, y se le propone', () => {
    const a = person({ goal: 'recomp', heightCm: 170, weightKg: 56.5 }); // IMC 19.6
    const plan = buildNutriPlan({ ...a, weightKg: 60 }, { today: TODAY });
    const old = describePlan(a, startState(plan, TODAY), plan.targets, TODAY);
    expect(plan.targets.default.kcal).toBeLessThan(plan.energy.maintenance - 100);
    expect(allTexts(old).join(' ')).not.toContain('no conviene recortar');
    const data = { ...review({ ...a, weightKg: 60 }, 56.5) };
    expect(reviewNutrition(data).some((s) => s.id === 'thin')).toBe(true);
    // En un descanso come lo que gasta, pero volvería al recorte: tampoco se le propone.
    const resting = review({ ...a, weightKg: 60 }, 56.5, true);
    resting.targets = targetsFor(a, resting.state.maintenance);
    const kinds = reviewNutrition(resting).map((s) => s.id);
    expect(kinds).toContain('thin');
    expect(kinds).not.toContain('resume');
    // Si ya come lo que gasta, no.
    expect(reviewNutrition(review(a, 56.5)).some((s) => s.id === 'thin')).toBe(false);
  });

  test('con porciones, mantenerse sin cambio no pide agregar nada', () => {
    const a = person({ goal: 'recomp', heightCm: 170, weightKg: 62, tracking: 'portions' });
    const data = review({ ...a, goal: 'lose' }, 57.5, true);
    const resting = { ...data, targets: targetsFor(a, data.state.maintenance) };
    const thin = reviewNutrition(resting).find((s) => s.id === 'thin')!;
    expect(thin.reason.text).toBe('Sigue con las porciones de hoy para quedarte en tu peso.');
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
    expect(goalAdvice(lean)!.text).toMatch(/tu peso sale «alto», pero por esa medida es músculo y no grasa/);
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
    // Con IMC menor de 23 nunca se manda a bajar, aunque tenga grasa.
    const slim = { sex: 'female', heightCm: 160, weightKg: 51.5, experience: 'mid', goal: 'gain' } as const;
    expect(goalAdvice(person({ ...slim, fat: measure(33, 'tape', 51.5) }))).toMatchObject({ goal: 'recomp' });
    expect(goalAdvice(person({ ...slim, bodyFat: 'high' }))).toMatchObject({ goal: 'recomp' });
    // A ojo no se afirma que su peso sea músculo.
    expect(goalAdvice(person({ goal: 'lose', bodyFat: 'lean', heightCm: 170, weightKg: 100 }))!.text).not.toMatch(/músculo y no grasa/);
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
  test('a más grasa, el gasto nunca sube; el ajuste nunca pasa de 20 %', async () => {
    await fc.assert(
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

  test('nadie con IMC menor de 20 obtiene un plan para bajar', async () => {
    await fc.assert(
      fc.property(rawProfile, fc.integer({ min: 140, max: 199 }), (r, bmi10) => {
        const a = person({ goal: 'lose', sex: r.sex, heightCm: r.heightCm, weightKg: (bmi10 / 10) * (r.heightCm / 100) ** 2 });
        expect(startError(a)).not.toBeNull();
      }),
      RUNS,
    );
  });

  test('nunca se aconseja bajar a alguien con poca grasa o delgada, y el consejo no da vueltas', async () => {
    let seen = 0;
    await fc.assert(
      fc.property(fc.oneof(profile, withFat), (a) => {
        const first = goalAdvice(a);
        if (!first) return;
        seen += 1;
        const thin = a.weightKg / (a.heightCm / 100) ** 2 < 20;
        const lean = a.fat ? fatLevel(a.sex, fatPctNow(a)!) === 'lean' : a.bodyFat === 'lean';
        if (thin || lean) expect(first.goal).toBe('gain');
        if (a.weightKg / (a.heightCm / 100) ** 2 < 23) expect(first.goal).not.toBe('lose');
        expect(goalAdvice({ ...a, goal: first.goal, goalWeightKg: null })).toBeNull();
        expect(first.text).not.toMatch(/kcal|calor|undefined|NaN| {2}/);
      }),
      RUNS,
    );
    expect(seen).toBeGreaterThan(300);
  });

  test('con grasa medida se respetan el mínimo y los topes de recorte, sin escalones', async () => {
    await fc.assert(
      fc.property(withFat, (raw) => {
        const a = { ...raw, goal: raw.goal === 'recomp' ? 'recomp' : 'lose', goalWeightKg: null, knownMaintenance: null } as NutriAnswers;
        fc.pre(startError(a) === null);
        const { formula } = energyOf(a);
        const { kcal } = caloriesFor(a, formula, 'formula');
        expect(kcal).toBeGreaterThanOrEqual(KCAL_FLOOR[a.sex]);
        expect(formula - kcal).toBeLessThanOrEqual(Math.min(formula * 0.25, 750) + 5);
        expect((formula - kcal) / 1100).toBeLessThanOrEqual(a.weightKg * 0.01 + 0.005);
        // Medio punto de grasa, lejos de lo que falla la medida, casi no mueve la meta al mismo ritmo.
        const near = { ...a, fat: { ...a.fat!, pct: a.fat!.pct + 0.5 } };
        fc.pre(startError(near) === null && tooThinToLose(near) === tooThinToLose(a) && safePace(near) === safePace(a));
        expect(Math.abs(caloriesFor(near, formula, 'formula').kcal - kcal)).toBeLessThanOrEqual(60);
      }),
      RUNS,
    );
  });

  test('con grasa medida el plan se arma, cumple el esquema y sus textos salen limpios', async () => {
    await fc.assert(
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

  test('una medida que no cabe en su cuerpo no cuenta', () => {
    const fat = (weightText: string, fatPctText: string, fatFrom: 'scan' | 'device' = 'device') =>
      toAnswers({ ...base, weightText, fatMode: 'known', fatPctText, fatFrom });
    // 170 cm: 72 kg de magra (24.9) sí; 99 kg (34.3), solo con escáner; 20 kg (6.9), nunca.
    expect(fat('80', '10').fat).not.toBeNull();
    expect(fat('110', '10')).toMatchObject({ fat: null, bodyFat: 'unknown' });
    expect(fat('110', '10', 'scan').fat).not.toBeNull();
    expect(fat('50', '60').fat).toBeNull();
    // Un POST directo no puede contradecir la medida ni fecharla con otro peso.
    const forged = { ...person(), heightCm: 170, bodyFat: 'high', fat: { pct: 10, from: 'device', atKg: 250 } } as NutriAnswers;
    expect(checkedFat(forged)).toMatchObject({ bodyFat: 'lean', fat: { pct: 10, atKg: 80 } });
    expect(checkedFat({ ...forged, sex: 'female', fat: { pct: 4, from: 'scan', atKg: 80 } }).fat).toBeNull();
  });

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
    // 2500 ± 4 × 7700 / 91 = 2838 y 2162; la mitad la pone la ecuación, 2710.
    ['down', '4', 2770],
    ['up', '4', 2440],
    ['same', '4', 2500],
    ['unknown', '', 2500],
    // Si cambió y no dice cuánto, lo que comía no es su mantenimiento.
    ['down', '', null],
    ['up', '40', null],
  ] as const)('comía 2500 y su peso: %s %s kg', (trend, trendKgText, expected) => {
    expect(toAnswers({ ...base, knownText: '2500', trend, trendKgText }).knownMaintenance).toBe(expected);
  });

  test('lo que sale de su cambio de peso nunca pasa de lo que acepta el servidor', () => {
    const a = toAnswers({
      sex: 'male', ageText: '20', heightText: '185', weightText: '160', job: 'heavy', steps: 'over-12k', cardio: 'high',
      trainingDays: 7, trainingMinutes: 120, trend: 'down', trendKgText: '20', knownText: '5200',
    });
    expect(a.knownMaintenance === null || a.knownMaintenance <= 6000).toBe(true);
    expect(nutriAnswersSchema.safeParse(a).success).toBe(true);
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
