/** Revisión semanal del plan de alimentación: reglas, aplicación y simulación. */
import * as fc from 'fast-check';
import { describe, expect, test } from 'vitest';
import { applyNutriSuggestions } from '../lib/nutriplan/apply';
import { toAnswers } from '../lib/nutriplan/draft';
import { energyOf } from '../lib/nutriplan/energy';
import { caloriesFor, KCAL_FLOOR, targetsFor, weeklyChange } from '../lib/nutriplan/plan';
import { planTips } from '../lib/nutriplan/reasons';
import { reviewNutrition, type NutriReviewData } from '../lib/nutriplan/review';
import type {
  NutriAnswers,
  NutriSuggestion,
  NutriWeekAnswers,
  WarningSign,
} from '../lib/nutriplan/types';
import { addDays } from '../lib/stats/calendar';

const TODAY = '2026-06-01';
/** Hombre de 30 años, 80 kg, baja a ritmo normal: gasto 2600, meta 2160, −0.4 kg/semana. */
const person = (over: Partial<NutriAnswers> = {}): NutriAnswers => ({
  ...toAnswers({
    goal: 'lose',
    sex: 'male',
    ageText: '30',
    heightText: '175',
    weightText: '80',
    trainingDays: 4,
    experience: 'mid',
  }),
  ...over,
});

const calm: NutriWeekAnswers = {
  adherence: 'most',
  hunger: 'ok',
  energy: 'good',
  strength: 'same',
  obstacle: 'none',
  waterShift: false,
  signs: [],
};

interface Setup {
  answers?: Partial<NutriAnswers>;
  current?: Partial<NutriWeekAnswers>;
  previous?: Partial<NutriWeekAnswers> | null;
  /** Días desde que empezó el plan. */
  age?: number;
  /** Días desde el último cambio de calorías. */
  since?: number;
  /** Hace cuántos días fue la revisión anterior; por omisión, una semana. */
  lastAgo?: number;
  /** Kilos por semana que marca la báscula. */
  rate?: number;
  /** Peso de hoy. */
  weightKg?: number;
  /** Calorías anotadas al día; 0 es no anotar. */
  eats?: number;
  proteinG?: number;
  maintenance?: number;
}

function week(setup: Setup = {}): NutriReviewData {
  const answers = person(setup.answers);
  const maintenance = setup.maintenance ?? 2600;
  const targets = targetsFor(answers, caloriesFor(answers, maintenance).kcal);
  const age = setup.age ?? 35;
  const rate = setup.rate ?? -0.4;
  const now = setup.weightKg ?? answers.weightKg;
  const eats = setup.eats ?? targets.default.kcal;
  const days = Array.from({ length: 28 }, (_, i) => i + 1);
  return {
    week: Math.floor(age / 7),
    today: TODAY,
    startedOn: addDays(TODAY, -age),
    answers,
    state: {
      maintenance,
      source: 'formula',
      caloriesSince: addDays(TODAY, -(setup.since ?? age)),
      dietSince: addDays(TODAY, -age),
      break: null,
    },
    targets,
    intake: eats
      ? days.map((i) => ({
          date: addDays(TODAY, -i),
          kcal: eats,
          proteinG: setup.proteinG ?? targets.default.proteinG,
        }))
      : [],
    // La media de los últimos 7 pesajes queda en el peso de hoy.
    weights: [0, ...days].map((i) => ({
      logDate: addDays(TODAY, -i),
      weightKg: now - (rate * (i - 3)) / 7,
    })),
    current: { ...calm, ...setup.current },
    previous: setup.previous ? { ...calm, ...setup.previous } : null,
    lastOn: age > (setup.lastAgo ?? 7) ? addDays(TODAY, -(setup.lastAgo ?? 7)) : null,
  };
}

const CALORIE_KINDS = ['calories', 'pace', 'break', 'resume', 'maintain'];
const changes = (list: NutriSuggestion[]) => list.filter((s) => CALORIE_KINDS.includes(s.kind));
const change = (list: NutriSuggestion[]) => changes(list)[0];
const byId = (list: NutriSuggestion[], id: string) => list.find((s) => s.id === id);
const text = (s: NutriSuggestion | undefined) => `${s?.title} ${s?.reason.text}`;
const toKcal = (s: NutriSuggestion | undefined) => (s && 'toKcal' in s ? s.toKcal : NaN);
const acceptAll = (data: NutriReviewData | NutriReviewData, list = reviewNutrition(data)) =>
  applyNutriSuggestions(data, list, list.map((s) => s.id));

describe('reglas', () => {
  test('va al ritmo previsto: sin cambios, con sus cifras', () => {
    const list = reviewNutrition(week({ rate: -0.4 }));
    expect(list.map((s) => s.kind)).toEqual(['keep']);
    expect(text(list[0])).toMatch(/0\.4 kg por semana/);
  });

  test('no baja de peso: baja hasta 200 kcal y explica el gasto medido', () => {
    const data = week({ rate: 0 });
    const s = change(reviewNutrition(data));
    expect(s.kind).toBe('calories');
    expect(data.targets.default.kcal - toKcal(s)).toBeGreaterThanOrEqual(100);
    expect(data.targets.default.kcal - toKcal(s)).toBeLessThanOrEqual(200);
    expect(text(s)).toMatch(/Baja a [\d,]+ kcal/);
    expect(text(s)).toMatch(/gasto medido.*2,1\d\d kcal.*2\d días/);
  });

  test('baja mucho más rápido de lo medido: sube', () => {
    const data = week({ rate: -0.62 });
    const s = change(reviewNutrition(data));
    expect(s.kind).toBe('calories');
    expect(toKcal(s)).toBeGreaterThan(data.targets.default.kcal);
  });

  test.each([
    ['poca adherencia', { current: { adherence: 'little' as const } }],
    ['agua que mueve la báscula', { current: { waterShift: true } }],
    ['cambio de hace menos de 14 días', { since: 13 }],
  ])('%s: no toca las calorías por medición', (_, setup) => {
    expect(changes(reviewNutrition(week({ rate: 0, ...setup })))).toEqual([]);
  });

  test('al ritmo previsto no se quita comida aunque la cuenta diga otra cosa', () => {
    // Anota 600 kcal de menos: el gasto «medido» sale bajo, pero la báscula va bien.
    expect(changes(reviewNutrition(week({ rate: -0.4, eats: 1600 })))).toEqual([]);
  });

  test('come por encima de la meta: primero seguirla', () => {
    const list = reviewNutrition(week({ rate: 0.2, eats: 2600 }));
    expect(changes(list)).toEqual([]);
    expect(text(byId(list, 'follow-target'))).toMatch(/2,600 kcal/);
  });

  test('sin registro: ajusta la mitad según la pendiente', () => {
    // Faltan 0.4 kg/semana: 440 kcal; la mitad, 220, topada a 200.
    const data = week({ rate: 0, eats: 0, answers: { tracking: 'portions' } });
    const s = change(reviewNutrition(data));
    expect(data.targets.default.kcal - toKcal(s)).toBeGreaterThanOrEqual(190);
    expect(s.kind === 'calories' && s.maintenance).toBe(2600 - (data.targets.default.kcal - toKcal(s)));
  });

  test('nunca baja del mínimo', () => {
    const data = week({ rate: 0, maintenance: 1800, answers: { weightKg: 60, heightCm: 165 } });
    for (const s of changes(reviewNutrition(data))) {
      expect(toKcal(s)).toBeGreaterThanOrEqual(KCAL_FLOOR.male);
    }
  });

  test('cae la fuerza con poca energía: se sube, no se baja', () => {
    const data = week({ rate: 0, current: { strength: 'down', energy: 'poor' } });
    const s = change(reviewNutrition(data));
    expect(toKcal(s) - data.targets.default.kcal).toBeGreaterThanOrEqual(190);
    expect(toKcal(s) - data.targets.default.kcal).toBeLessThanOrEqual(200);
    expect(text(s)).toMatch(/fuerza/);
  });

  test('fuerza abajo dos semanas: nunca propone subir más allá del gasto', () => {
    const data = week({ current: { strength: 'down' }, previous: { strength: 'down' } });
    expect(toKcal(change(reviewNutrition(data)))).toBeLessThanOrEqual(2600);
    expect(change(reviewNutrition(data)).kind).toBe('calories');
  });

  test('mareos: primero consultar y volver a comer lo que gasta', () => {
    const list = reviewNutrition(week({ rate: 0, current: { signs: ['dizzy'] } }));
    expect(list[0].kind).toBe('consult');
    expect(text(list[0])).toMatch(/regular/);
    expect(changes(list).map((s) => s.kind)).toEqual(['maintain']);
  });

  test.each<[string, Setup, boolean]>([
    ['mareos', { current: { signs: ['dizzy'] } }, false],
    ['atracones', { current: { signs: ['binge'] } }, false],
    ['angustia', { current: { signs: ['anxiety'] } }, false],
    ['sin regla', { answers: { sex: 'female' }, current: { signs: ['no-period'] } }, true],
    ['bajo peso', { weightKg: 55, answers: { weightKg: 55 } }, true],
    ['sin números', { answers: { tracking: 'portions' }, current: { signs: ['dizzy'] } }, false],
  ])('%s: ofrece dejar el recorte y, al aplicarlo, ya no baja', (_name, setup, required) => {
    const data = week(setup);
    const list = reviewNutrition(data);
    expect(list[0].kind).toBe('consult');
    const stop = change(list);
    expect(stop).toMatchObject({ kind: 'maintain' });
    // Lo que al inicio impide el plan, después no se deja a elección.
    expect('required' in stop && stop.required === true).toBe(required);
    // Al guardarse no dice por qué.
    expect(text(stop)).not.toMatch(/mareo|atrac|angusti|regla/i);
    const out = acceptAll(data, list);
    expect(out.answers.goal).toBe('maintain');
    expect(out.targets.default.kcal).toBeGreaterThanOrEqual(data.state.maintenance - 30);
    // La semana siguiente ya no propone comer menos.
    const later = reviewNutrition({ ...data, ...out, current: calm });
    for (const s of changes(later)) expect(toKcal(s)).toBeGreaterThanOrEqual(out.targets.default.kcal);
  });

  test('en un descanso, una señal también cierra la dieta', () => {
    const data = week({ answers: { sex: 'female' }, current: { signs: ['no-period'] } });
    data.state.break = { until: TODAY, resume: data.targets };
    const out = acceptAll(data, reviewNutrition(data));
    expect(out.answers.goal).toBe('maintain');
    expect(out.state.break).toBeNull();
  });

  test.each<[WarningSign, RegExp]>([
    ['binge', /deja de contar/i],
    ['anxiety', /profesional/],
    ['no-period', /regla/],
  ])('señal %s', (sign, expected) => {
    const list = reviewNutrition(week({ current: { signs: [sign] } }));
    expect(list[0].kind).toBe('consult');
    expect(text(list[0])).toMatch(expected);
    const portions = list.some((s) => s.kind === 'tracking' && s.tracking === 'portions');
    expect(portions).toBe(sign !== 'no-period');
  });

  test('peso bajo sin querer subir, o bajando muy rápido: consultar', () => {
    const thin = reviewNutrition(week({ weightKg: 55, answers: { weightKg: 55 } }));
    expect(thin[0].kind).toBe('consult');
    const fast = reviewNutrition(week({ rate: -1 }));
    expect(fast[0].kind).toBe('consult');
    expect(toKcal(change(fast))).toBeGreaterThan(week().targets.default.kcal);
  });

  test('descanso en curso: solo avisa hasta cuándo; al terminar, volver', () => {
    const data = week({ rate: 0, current: { obstacle: 'weekends' } });
    data.state.break = { until: addDays(TODAY, 3), resume: data.targets };
    const during = reviewNutrition(data);
    expect(changes(during)).toEqual([]);
    expect(text(byId(during, 'keep'))).toMatch(/4 de junio/);
    expect(byId(during, 'obstacle')).toBeDefined();
    data.state.break.until = TODAY;
    expect(change(reviewNutrition(data)).kind).toBe('resume');
  });

  test('meta de peso alcanzada: mantener con las calorías del gasto', () => {
    const s = change(reviewNutrition(week({ answers: { goalWeightKg: 80 } })));
    expect(s.kind).toBe('maintain');
    expect(toKcal(s)).toBe(2600);
  });

  test('12 semanas a dieta con hambre: descanso de 1; 16 o más, de 2', () => {
    const one = change(reviewNutrition(week({ age: 56, since: 50, answers: { dietedWeeks: 4 } })));
    expect(one).toMatchObject({ kind: 'break', weeks: 1, toKcal: 2600 });
    expect(text(one)).toMatch(/no baja más grasa/);
    const two = change(reviewNutrition(week({ age: 56, since: 50, answers: { dietedWeeks: 12 } })));
    expect(two).toMatchObject({ kind: 'break', weeks: 2 });
    const notHungry = week({ age: 56, since: 50, answers: { dietedWeeks: 12 }, current: { hunger: 'low' } });
    expect(changes(reviewNutrition(notHungry))).toEqual([]);
  });

  test('el descanso no se salta si pasaron más de siete días entre dos revisiones', () => {
    const breaks = (age: number, lastAgo: number, over: Setup = {}) =>
      reviewNutrition(week({ age, lastAgo, since: 10, ...over })).some((s) => s.kind === 'break');
    // La anterior fue el día 82, en la semana 11; esta, el 91, ya en la 13.
    expect(breaks(91, 9)).toBe(true);
    // Si la anterior ya fue en la 12, no insiste hasta la 16.
    expect(breaks(91, 7)).toBe(false);
    expect(breaks(117, 11)).toBe(true);
    // En la primera cuenta lo que ya traía: con 12 al empezar, espera a la 16.
    expect(breaks(7, 7, { answers: { dietedWeeks: 12 } })).toBe(false);
    expect(breaks(12, 12, { answers: { dietedWeeks: 12 } })).toBe(false);
  });

  test('si rechaza el descanso no insiste cada semana, y tras descansar la cuenta empieza de nuevo', () => {
    const at = (weeks: number) => week({ age: weeks * 7, rate: -0.45 });
    const kinds = [12, 13, 14, 15, 16].map((w) => change(reviewNutrition(at(w)))?.kind === 'break');
    expect(kinds).toEqual([true, false, false, false, true]);
    const paused = acceptAll(at(12));
    const until = paused.state.break!.until;
    const back = acceptAll({ ...at(12), ...paused, today: until });
    expect(back.state.dietSince).toBe(until);
    expect(back.answers.dietedWeeks).toBe(0);
  });

  test('perder agua al empezar o por otra causa no es una alarma; después sí', () => {
    expect(reviewNutrition(week({ age: 14, rate: -1.2 }))[0].kind).not.toBe('consult');
    expect(reviewNutrition(week({ rate: -1.2, current: { waterShift: true } }))[0].kind).not.toBe('consult');
    expect(reviewNutrition(week({ age: 28, rate: -1.2 }))[0].kind).toBe('consult');
  });

  test('sin números: porciones de mano, nunca calorías', () => {
    const setups: Setup[] = [
      { rate: 0 },
      { rate: -0.62 },
      { rate: -0.4 },
      { current: { strength: 'down', energy: 'poor' } },
      { current: { hunger: 'high', obstacle: 'hunger' }, previous: { hunger: 'high' } },
      { age: 84 },
      { answers: { goalWeightKg: 80 } },
    ];
    let moved = 0;
    for (const setup of setups) {
      const answers = { ...setup.answers, tracking: 'portions' as const };
      for (const s of reviewNutrition(week({ ...setup, eats: 0, answers }))) {
        expect(text(s)).not.toMatch(/kcal|\d calor/i);
        if (/puño/.test(text(s))) moved += 1;
      }
    }
    expect(moved).toBeGreaterThanOrEqual(4);
    // Quien pide dejar de contar tampoco ve calorías en esa revisión.
    for (const s of reviewNutrition(week({ rate: 0, current: { signs: ['anxiety'] } }))) {
      expect(text(s)).not.toMatch(/kcal/);
    }
  });

  test.each(['hunger', 'cravings', 'weekends', 'time', 'eating-out', 'protein', 'money'] as const)(
    'sin números, el consejo para «%s» no habla de calorías ni pide anotar',
    (obstacle) => {
      const quiet: Setup[] = [
        { answers: { tracking: 'portions' }, current: { obstacle } },
        { answers: { tracking: 'portions' }, current: { obstacle, adherence: 'little' } },
        { current: { obstacle, signs: ['binge'] } },
        { current: { obstacle, adherence: 'little', signs: ['anxiety'] } },
      ];
      for (const setup of quiet) {
        const all = reviewNutrition(week({ ...setup, rate: -0.4, eats: 0 })).map(text).join(' ');
        expect(all).not.toMatch(/kcal|calor|registra|diario/i);
      }
    },
  );

  test('el plan por porciones tampoco las menciona en sus consejos', () => {
    const tips = planTips(
      person({
        tracking: 'portions', obstacles: ['hunger', 'cravings', 'weekends', 'eating-out'], eatingOut: 'often', alcohol: 'many',
        sugaryDrinks: 'many',
      }),
    );
    expect(tips.map((t) => t.text).join(' ')).not.toMatch(/kcal|calor|registra/i);
    expect(planTips(person({ alcohol: 'many' })).map((t) => t.text).join(' ')).toMatch(/suma calorías/);
  });

  test('8 semanas con hambre alta dos veces: descanso', () => {
    const data = week({ age: 56, current: { hunger: 'high' }, previous: { hunger: 'high' } });
    expect(change(reviewNutrition(data)).kind).toBe('break');
  });

  test('hambre alta dos veces: un ritmo más lento', () => {
    const data = week({ current: { hunger: 'high' }, previous: { hunger: 'high' } });
    const s = change(reviewNutrition(data));
    expect(s).toMatchObject({ kind: 'pace', pace: 'slow' });
    // La meta del ritmo tranquilo son 2340; al redondear los macros puede variar 5.
    expect(Math.abs(toKcal(s) - 2340)).toBeLessThanOrEqual(5);
  });

  test('poca adherencia: simplificar y contar solo proteína', () => {
    const list = reviewNutrition(week({ current: { adherence: 'little', obstacle: 'time' } }));
    expect(byId(list, 'tracking')).toMatchObject({ kind: 'tracking', tracking: 'protein' });
    expect(text(byId(list, 'tracking'))).toMatch(/cocina una vez/i);
    expect(byId(list, 'obstacle')).toBeUndefined();
  });

  test('hambre como obstáculo: una comida más', () => {
    const list = reviewNutrition(week({ current: { hunger: 'high', obstacle: 'hunger' } }));
    expect(byId(list, 'meals')).toMatchObject({ kind: 'meals', meals: 5, hungry: 'even' });
  });

  test('poca proteína: cuánto falta y dos alimentos', () => {
    const data = week({ proteinG: 100, answers: { diet: 'vegan', allergens: ['soy'] } });
    const tip = text(byId(reviewNutrition(data), 'protein'));
    expect(tip).toContain(`${data.targets.default.proteinG - 100} g`);
    expect(tip).toMatch(/lentejas.*18 g.*frijoles.*15 g/);
  });

  test('faltan datos: dice exactamente qué', () => {
    const data = week({ eats: 0 });
    data.weights = data.weights.slice(0, 3);
    const tip = text(byId(reviewNutrition(data), 'data'));
    expect(tip).toMatch(/3 pesajes/);
    expect(tip).toMatch(/14 días de comida/);
  });
});

describe('aplicar', () => {
  test('sin aceptadas queda igual y no muta', () => {
    const data = week({ rate: 0 });
    const copy = structuredClone(data);
    const out = applyNutriSuggestions(data, reviewNutrition(data), ['nada']);
    expect(out).toEqual({ answers: copy.answers, state: copy.state, targets: copy.targets });
    acceptAll(data);
    expect(data).toEqual(copy);
  });

  test('calorías: mueve las metas y guarda el gasto', () => {
    const data = week({ rate: 0, weightKg: 79 });
    const list = reviewNutrition(data);
    const s = change(list);
    const out = applyNutriSuggestions(data, list, [s.id]);
    expect(out.targets.default.kcal).toBe(toKcal(s));
    expect(out.targets.default.proteinG).toBe(data.targets.default.proteinG);
    expect(out.state).toMatchObject({ source: 'measured', caloriesSince: TODAY });
    expect(out.state.maintenance).toBe(s.kind === 'calories' && s.maintenance);
    expect(out.answers.weightKg).toBeCloseTo(79, 1);
  });

  test('descanso y regreso dejan las metas como estaban', () => {
    const data = week({ age: 56, since: 50, answers: { dietedWeeks: 12, dayPattern: 'training-more' } });
    const paused = acceptAll(data);
    expect(paused.targets.default.kcal).toBeGreaterThanOrEqual(2590);
    expect(paused.state.break?.until).toBe(addDays(TODAY, 14));
    const later = { ...data, ...paused, today: addDays(TODAY, 14) };
    const back = acceptAll(later);
    expect(back.targets).toEqual(data.targets);
    expect(back.state.break).toBeNull();
  });

  test('mantener: cambia el objetivo y las metas', () => {
    const data = week({ answers: { goalWeightKg: 80 } });
    const out = acceptAll(data);
    expect(out.answers).toMatchObject({ goal: 'maintain', goalWeightKg: null });
    expect(out.targets).toEqual(targetsFor(out.answers, 2600));
    expect(out.state.caloriesSince).toBe(TODAY);
  });

  test('ritmo, comidas y registro cambian la respuesta', () => {
    const slow = acceptAll(week({ current: { hunger: 'high', obstacle: 'hunger' }, previous: { hunger: 'high' } }));
    expect(slow.answers).toMatchObject({ pace: 'slow', meals: 5 });
    expect(Math.abs(slow.targets.default.kcal - 2340)).toBeLessThanOrEqual(5);
    const simple = acceptAll(week({ current: { adherence: 'little' } }));
    expect(simple.answers.tracking).toBe('protein');
  });
});

/** En cetogénica y baja en carbohidrato los ajustes salen de la grasa. */
const CARB_LIMIT: Partial<Record<NutriAnswers['method'], number>> = { keto: 50, 'low-carb': 130 };
function expectCarbLimit(method: NutriAnswers['method'], targets: NutriReviewData['targets']) {
  for (const day of Object.values(targets)) {
    expect(day.carbsG).toBeLessThanOrEqual(CARB_LIMIT[method] ?? Infinity);
  }
}

describe.each(['keto', 'low-carb'] as const)('con %s', (method) => {
  test.each<[string, Setup]>([
    ['sube por fuerza', { current: { strength: 'down', energy: 'poor' } }],
    ['sube por ir muy rápido', { rate: -0.62 }],
    ['baja por medición', { rate: 0 }],
    ['ritmo más lento', { current: { hunger: 'high' }, previous: { hunger: 'high' } }],
    ['mantener', { answers: { goalWeightKg: 80 } }],
    ['descanso', { age: 56, since: 50, answers: { dietedWeeks: 12 } }],
  ])('%s sin pasar su límite de carbohidrato', (_, setup) => {
    const data = week({ ...setup, answers: { ...setup.answers, method } });
    const list = reviewNutrition(data);
    expect(changes(list)).toHaveLength(1);
    expectCarbLimit(method, acceptAll(data, list).targets);
  });

  test('descanso y regreso dejan las metas idénticas', () => {
    const data = week({ age: 56, since: 50, answers: { dietedWeeks: 12, method } });
    const paused = acceptAll(data);
    expect(paused.state.break).not.toBeNull();
    const back = acceptAll({ ...data, ...paused, today: paused.state.break!.until });
    expect(back.targets).toEqual(data.targets);
  });
});

// ------------------------------------------------------------ Propiedades

const pick = <T>(...values: T[]) => fc.constantFrom(...values);

const anyAnswer: fc.Arbitrary<NutriWeekAnswers> = fc.record({
  adherence: pick('most' as const, 'half' as const, 'little' as const),
  hunger: pick('low' as const, 'ok' as const, 'high' as const),
  energy: pick('good' as const, 'fair' as const, 'poor' as const),
  strength: pick('up' as const, 'same' as const, 'down' as const, 'no-training' as const),
  obstacle: pick('none' as const, 'hunger' as const, 'cravings' as const, 'time' as const, 'protein' as const),
  waterShift: fc.boolean(),
  // Lo normal es no tener señales ni descanso: con todo al azar, casi todas las
  // semanas serían de consulta y las demás reglas apenas se probarían.
  signs: fc.oneof(
    { weight: 3, arbitrary: fc.constant<WarningSign[]>([]) },
    {
      weight: 1,
      arbitrary: fc.subarray<WarningSign>(['dizzy', 'binge', 'anxiety', 'no-period'], { maxLength: 2 }),
    },
  ),
});

const anyWeek: fc.Arbitrary<NutriReviewData> = fc
  .record({
    goal: pick('lose' as const, 'recomp' as const, 'maintain' as const, 'gain' as const),
    pace: pick('slow' as const, 'normal' as const, 'fast' as const),
    sex: pick('male' as const, 'female' as const, 'unspecified' as const),
    method: pick('flexible' as const, 'keto' as const, 'low-carb' as const, 'time-restricted' as const),
    tracking: pick('macros' as const, 'protein' as const, 'portions' as const),
    diet: pick('omnivore' as const, 'vegan' as const),
    meals: pick(3 as const, 4 as const, 5 as const),
    dayPattern: pick('same' as const, 'training-more' as const),
    dietedWeeks: pick(0 as const, 4 as const, 12 as const, 20 as const),
    weightKg: fc.integer({ min: 45, max: 140 }),
    goalWeightKg: fc.option(fc.integer({ min: 55, max: 100 })),
    maintenance: fc.integer({ min: 1500, max: 3800 }),
    age: fc.integer({ min: 7, max: 200 }),
    since: fc.integer({ min: 0, max: 100 }),
    rate: fc.double({ min: -1.5, max: 1, noNaN: true }),
    eats: fc.oneof(fc.constant(0), fc.integer({ min: 900, max: 4000 })),
    proteinG: fc.integer({ min: 30, max: 250 }),
    weighIns: fc.integer({ min: 0, max: 29 }),
    onBreak: fc.oneof(
      { weight: 3, arbitrary: fc.constant(null) },
      { weight: 1, arbitrary: fc.integer({ min: -5, max: 10 }) },
    ),
    current: anyAnswer,
    previous: fc.option(anyAnswer),
  })
  .map((r) => {
    const data = week({
      answers: {
        goal: r.goal,
        pace: r.pace,
        sex: r.sex,
        method: r.method,
        tracking: r.tracking,
        diet: r.diet,
        meals: r.meals,
        dayPattern: r.dayPattern,
        dietedWeeks: r.dietedWeeks,
        weightKg: r.weightKg,
        goalWeightKg: r.goalWeightKg,
      },
      maintenance: r.maintenance,
      age: r.age,
      since: Math.min(r.since, r.age),
      rate: r.rate,
      eats: r.eats,
      proteinG: r.proteinG,
      current: r.current,
      previous: r.previous,
    });
    data.weights = data.weights.slice(0, r.weighIns);
    if (r.onBreak !== null) {
      data.state.break = { until: addDays(TODAY, r.onBreak), resume: data.targets };
    }
    return data;
  });

test('propiedades con miles de semanas al azar', async () => {
  const seen = new Set<string>();
  await fc.assert(
    fc.property(anyWeek, (data) => {
      const list = reviewNutrition(data);
      list.forEach((s) => seen.add(s.kind));
      expect(list.length).toBeGreaterThanOrEqual(1);
      expect(list.length).toBeLessThanOrEqual(4);
      expect(new Set(list.map((s) => s.id)).size).toBe(list.length);
      expect(changes(list).length).toBeLessThanOrEqual(1);
      expect(JSON.stringify(list)).not.toMatch(/undefined|NaN|Infinity|null/);
      const from = data.targets.default.kcal;
      const floor = KCAL_FLOOR[data.answers.sex];
      for (const s of list) {
        if (s.kind !== 'calories') continue;
        expect(Math.abs(s.toKcal - s.fromKcal)).toBeLessThanOrEqual(200);
        if (s.toKcal < s.fromKcal) expect(s.toKcal).toBeGreaterThanOrEqual(floor);
      }
      if (data.current.signs.length) {
        if (data.answers.goal === 'lose' || data.answers.goal === 'recomp') {
          expect(list.some((s) => s.kind === 'maintain')).toBe(true);
        }
        expect(list[0].kind).toBe('consult');
        for (const s of changes(list)) expect(toKcal(s)).toBeGreaterThanOrEqual(from);
      }
      const out = acceptAll(data, list);
      expectCarbLimit(data.answers.method, out.targets);
      if (!list.some((s) => s.kind === 'maintain' || s.kind === 'resume')) {
        for (const day of ['default', 'training', 'rest'] as const) {
          expect(out.targets[day].proteinG).toBe(data.targets[day].proteinG);
        }
      }
      if (list.some((s) => s.kind === 'break')) {
        const later = { ...data, ...out, today: out.state.break!.until, current: calm };
        const after = reviewNutrition(later);
        // Con algo que consultar no se propone volver a comer menos.
        if (after.some((s) => s.kind === 'resume')) {
          expect(acceptAll(later, after).targets).toEqual(data.targets);
        } else if (after.some((s) => s.id === 'thin')) {
          // Ya muy delgada, tras el descanso se propone quedarse: nunca comer menos.
          expect(toKcal(byId(after, 'thin'))).toBeGreaterThanOrEqual(out.targets.default.kcal - 5);
        } else {
          expect(after[0].kind).toBe('consult');
        }
      }
    }),
    { numRuns: 4000 },
  );
  // Que no pasen en vacío: se vieron todos los tipos de sugerencia.
  expect([...seen].sort()).toEqual(
    ['break', 'calories', 'consult', 'keep', 'maintain', 'meals', 'pace', 'resume', 'tip', 'tracking'],
  );
}, 30_000);

// ------------------------------------------- Planes de antes de afinar la cuenta

describe('un plan que partió de la cuenta vieja', () => {
  const NOW = energyOf(person({ goal: 'lose' })).maintenance;
  const TITLE = 'Afiné la cuenta de tu gasto';
  /** Una semana de plan, sin registro y con dos pesajes: nada dice aún cómo va. */
  const old = (over: Setup = {}, data = week({ age: 7, maintenance: NOW + 200, ...over })): NutriReviewData => ({
    ...data,
    intake: [],
    weights: data.weights.slice(0, 2),
  });
  const titles = (data: NutriReviewData) => reviewNutrition(data).map((s) => s.reason.title);

  test('se le propone bajar, y queda como cálculo, no como medición', () => {
    const data = old();
    const found = byId(reviewNutrition(data), 'calories');
    expect(found?.reason.title).toBe(TITLE);
    const gap = data.targets.default.kcal - toKcal(found);
    expect(gap).toBeGreaterThanOrEqual(90);
    expect(gap).toBeLessThanOrEqual(200);
    const after = acceptAll(data);
    expect(after.state).toMatchObject({ source: 'formula', maintenance: NOW });
  });

  test('en porciones lo explica sin una caloría', () => {
    const [found] = reviewNutrition(old({ answers: { tracking: 'portions' } }));
    expect(text(found)).toMatch(/Quita .* Afiné la cuenta/);
    expect(text(found)).not.toMatch(/kcal|calor/);
  });

  test('si no la acepta no se repite, y a un plan nuevo no le sale', () => {
    // En 2027, su revisión anterior ya fue con la cuenta afinada.
    const later = (over: Partial<NutriReviewData>) => titles({ ...old(), ...over });
    expect(later({ lastOn: '2027-01-09' })).not.toContain(TITLE);
    expect(later({ startedOn: '2027-01-02' })).not.toContain(TITLE);
  });

  test('no contradice lo que ya se midió ni toca a quien no debe', () => {
    const quiet = (data: NutriReviewData) => expect(titles(data)).not.toContain(TITLE);
    // Come sobre su meta y baja lo que toca a eso: su gasto medido es el del plan.
    quiet(week({ maintenance: NOW + 200, eats: 2676, rate: -0.25 }));
    quiet(old({ current: { waterShift: true } }));
    // Acaba de subir por hambre: aún no se juzga.
    quiet(old({ age: 28, since: 7 }));
    quiet(old({ current: { hunger: 'high' } }));
    quiet(old({ current: { strength: 'down' } }));
    quiet(old({ current: { signs: ['dizzy'] } }));
    quiet(old({ answers: { goal: 'gain' } }));
    quiet({ ...old(), state: { ...old().state, source: 'measured' } });
  });
});

test('sin registro, corregir por la báscula no mete el margen en el gasto', () => {
  const NOW = energyOf(person({ goal: 'lose' })).maintenance;
  const answers = person({ goal: 'lose', tracking: 'portions' });
  const targets = targetsFor(answers, caloriesFor(answers, NOW, 'formula').kcal);
  const data = { ...week({ maintenance: NOW, answers: { tracking: 'portions' }, rate: 0, eats: 0 }), targets };
  const after = acceptAll(data);
  expect(after.state.source).toBe('measured');
  // Con el gasto que queda, la meta nueva es un recorte normal y no uno mayor.
  const wanted = caloriesFor(after.answers, after.state.maintenance).kcal;
  expect(Math.abs(wanted - after.targets.default.kcal)).toBeLessThanOrEqual(80);
});

test('parar la dieta o llegar a la meta da lo que se gasta, sin margen', () => {
  const NOW = energyOf(person({ goal: 'lose' })).maintenance;
  const stop = byId(reviewNutrition(week({ maintenance: NOW, current: { signs: ['no-period'] } })), 'stop');
  expect(toKcal(stop)).toBe(NOW);
  const there = week({ maintenance: NOW, answers: { goalWeightKg: 90 }, weightKg: 89 });
  expect(toKcal(byId(reviewNutrition(there), 'maintain'))).toBe(NOW);
});

// ------------------------------------------------------------- Simulación

/** Generador con semilla: la simulación da siempre lo mismo. */
function random(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function simulate(seed: number, tracking: NutriAnswers['tracking']) {
  const next = random(seed);
  const gauss = () => Math.sqrt(-2 * Math.log(1 - next())) * Math.cos(2 * Math.PI * next());
  let answers = person({
    goal: next() < 0.75 ? 'lose' : 'gain',
    sex: next() < 0.5 ? 'male' : 'female',
    weightKg: 65 + Math.round(next() * 30),
    tracking,
  });
  const estimate = energyOf(answers).maintenance;
  const real = estimate + (next() * 800 - 400);
  let targets = targetsFor(answers, caloriesFor(answers, estimate, 'formula').kcal);
  const expected = weeklyChange(caloriesFor(answers, estimate).kcal, estimate);
  const start = addDays(TODAY, -112);
  let state: NutriReviewData['state'] = {
    maintenance: estimate,
    source: 'formula',
    caloriesSince: start,
    dietSince: start,
    break: null,
  };
  let weight = answers.weightKg;
  let half = 0;
  let changed = 0;
  const intake: NutriReviewData['intake'] = [];
  const weights: NutriReviewData['weights'] = [];
  for (let day = 0; day < 112; day += 1) {
    const date = addDays(start, day);
    const eaten = targets.default.kcal + gauss() * 150;
    if (tracking !== 'portions' && next() < 0.9) {
      intake.push({ date, kcal: Math.round(eaten), proteinG: targets.default.proteinG });
    }
    if (next() < 0.6) weights.push({ logDate: date, weightKg: weight + gauss() * 0.45 });
    weight += (eaten - real) / 7700;
    if (day === 55) half = weight;
    if (day % 7 !== 6) continue;
    const today = addDays(date, 1);
    const since = addDays(today, -35);
    const data: NutriReviewData = {
      week: (day + 1) / 7,
      today,
      startedOn: start,
      answers,
      state,
      targets,
      intake: intake.filter((d) => d.date >= since),
      weights: weights.filter((w) => w.logDate >= since),
      current: { ...calm, hunger: 'low' },
      previous: null,
      lastOn: day > 6 ? addDays(today, -7) : null,
    };
    const list = reviewNutrition(data);
    // El freno por quedar muy delgada no es un vaivén de la cuenta.
    changed += changes(list).filter((s) => s.id !== 'thin').length;
    ({ answers, state, targets } = acceptAll(data, list));
  }
  const rate = (weight - half) / 8;
  return { close: Math.abs(rate - expected) < 0.2, changed };
}

describe('simulación de 16 semanas con un gasto distinto del estimado', () => {
  test.each(['macros', 'portions'] as const)('registrando: %s', (tracking) => {
    const runs = Array.from({ length: 300 }, (_, i) => simulate(i + 1, tracking));
    const close = runs.filter((r) => r.close).length / runs.length;
    const calmRuns = runs.filter((r) => r.changed <= 5).length / runs.length;
    expect(close).toBeGreaterThanOrEqual(0.85);
    // Sin oscilar: nadie pasa de 5 cambios.
    expect(calmRuns).toBe(1);
    expect(runs.some((r) => r.changed >= 2)).toBe(true);
  });
});
