/** Perfiles inventados y ayudas que comparten las pruebas del plan de alimentación. */
import { expect } from 'vitest';
import * as fc from 'fast-check';
import { toAnswers } from '../lib/nutriplan/draft';
import { METHODS, methodBlock } from '../lib/nutriplan/methods';
import { buildNutriPlan, startError } from '../lib/nutriplan/plan';
import type {
  Allergen,
  Diet,
  EatingMethod,
  NutriAnswers,
  NutriPlan,
  Pace,
} from '../lib/nutriplan/types';
import { addDays } from '../lib/stats/calendar';

export const TODAY = '2026-12-24';
export const FLOOR = { male: 1500, female: 1200, unspecified: 1350 } as const;
export const METHOD_IDS = Object.keys(METHODS) as EatingMethod[];
export const PACES: Pace[] = ['slow', 'normal', 'fast'];

/** Perfil base: sentado, sin pasos ni pesas (actividad «inactiva»). */
export const person = (over: Partial<NutriAnswers> = {}): NutriAnswers => ({
  ...toAnswers({}),
  sex: 'male',
  age: 30,
  heightCm: 180,
  weightKg: 80,
  steps: 'under-5k',
  ...over,
});
export const lifts = { trainingDays: 4, trainingMinutes: 60 } as const;
export const LOW = { job: 'standing', steps: '5-8k', ...lifts } as const; // PAL 1.58
export const ACTIVE = { job: 'moving', steps: '8-12k', ...lifts } as const; // PAL 1.66
export const VERY = { job: 'heavy', steps: 'over-12k', trainingDays: 5, trainingMinutes: 60 } as const; // PAL 1.88

// ------------------------------------------------------------ Generadores

export const one = <T>(...values: T[]) => fc.constantFrom(...values);
export const some = <T>(values: T[]) => fc.subarray(values);

export const rawProfile = fc.record({
  goal: one<NutriAnswers['goal']>('lose', 'recomp', 'maintain', 'gain'),
  pace: one<Pace>(...PACES),
  goalDelta: fc.option(fc.integer({ min: 1, max: 30 }), { nil: null }),
  meetIn: fc.option(fc.integer({ min: -10, max: 300 }), { nil: null }),
  meetOver: fc.integer({ min: -10, max: 15 }),
  sex: one<NutriAnswers['sex']>('male', 'female', 'unspecified'),
  age: fc.integer({ min: 18, max: 90 }),
  heightCm: fc.integer({ min: 145, max: 200 }),
  bmi10: fc.integer({ min: 186, max: 450 }),
  bodyFat: one<NutriAnswers['bodyFat']>('unknown', 'lean', 'average', 'high'),
  experience: one<NutriAnswers['experience']>('none', 'new', 'mid', 'advanced'),
  job: one<NutriAnswers['job']>('sitting', 'standing', 'moving', 'heavy'),
  steps: one<NutriAnswers['steps']>('unknown', 'under-5k', '5-8k', '8-12k', 'over-12k'),
  trainingDays: one<NutriAnswers['trainingDays']>(0, 1, 2, 3, 4, 5, 6, 7),
  minutes: one<NutriAnswers['trainingMinutes']>(30, 45, 60, 75, 90, 120),
  cardio: one<NutriAnswers['cardio']>('none', 'light', 'medium', 'high', 'extreme'),
  trainTime: one<NutriAnswers['trainTime']>('fasted', 'morning', 'midday', 'evening', 'night', 'varies'),
  sleep: one<NutriAnswers['sleep']>('less-6', '6-7', '7-plus'),
  dayPattern: one<NutriAnswers['dayPattern']>('same', 'training-more'),
  method: one<EatingMethod>(...METHOD_IDS),
  diet: one<Diet>('omnivore', 'pescatarian', 'vegetarian', 'vegan'),
  allergens: some<Allergen>(['milk', 'lactose', 'gluten', 'egg', 'fish', 'shellfish', 'peanut', 'tree-nut', 'soy']),
  meals: one<NutriAnswers['meals']>(3, 4, 5, 6),
  hungry: one<NutriAnswers['hungry']>('morning', 'afternoon', 'night', 'even'),
  cooking: one<NutriAnswers['cooking']>('none', 'quick', 'cook'),
  budget: one<NutriAnswers['budget']>('tight', 'normal', 'free'),
  eatingOut: one<NutriAnswers['eatingOut']>('rarely', 'some', 'often'),
  tracking: one<NutriAnswers['tracking']>('macros', 'protein', 'portions'),
  known: fc.option(fc.integer({ min: 100, max: 600 }).map((n) => n * 10), { nil: null }),
  dietedWeeks: one<NutriAnswers['dietedWeeks']>(0, 4, 12, 20),
  obstacles: some<NutriAnswers['obstacles'][number]>(['hunger', 'cravings', 'weekends', 'time', 'eating-out', 'protein', 'money']),
  sugaryDrinks: one<NutriAnswers['sugaryDrinks']>('none', 'one', 'many'),
  alcohol: one<NutriAnswers['alcohol']>('none', 'few', 'some', 'many'),
  caffeine: one<NutriAnswers['caffeine']>('none', 'some', 'many'),
  bedtime: one<NutriAnswers['bedtime']>(21, 22, 23, 24, 25),
  supplements: some<NutriAnswers['supplements'][number]>(['protein', 'creatine', 'creatine-new', 'pre-workout', 'fat-burner', 'bcaa']),
  gentle: fc.boolean(),
  lowSodium: fc.boolean(),
});

/** Perfiles como los que salen del cuestionario y con los que sí se arma un plan. */
export const profile: fc.Arbitrary<NutriAnswers> = rawProfile
  .map(({ goalDelta, meetIn, meetOver, bmi10, minutes, known, ...r }): NutriAnswers => {
    const weightKg = Math.round((bmi10 / 10) * (r.heightCm / 100) ** 2 * 10) / 10;
    const trains = r.trainingDays > 0;
    const sign = r.goal === 'lose' ? -1 : 1;
    const changes = r.goal === 'lose' || r.goal === 'gain';
    const goalWeightKg = changes && goalDelta !== null ? Math.round(weightKg + sign * goalDelta) : null;
    const bad =
      goalWeightKg !== null &&
      (sign * (goalWeightKg - weightKg) <= 0 || goalWeightKg / (r.heightCm / 100) ** 2 < 18.5);
    return {
      ...r,
      weightKg,
      goalWeightKg: bad ? null : goalWeightKg,
      meet:
        r.goal !== 'gain' && meetIn !== null
          ? { date: addDays(TODAY, meetIn), limitKg: Math.round(weightKg - meetOver) }
          : null,
      trainingMinutes: trains ? minutes : 0,
      trainTime: trains ? r.trainTime : 'varies',
      dayPattern: trains && r.trainingDays < 7 ? r.dayPattern : 'same',
      method: methodBlock(r.method, r) ? 'flexible' : r.method,
      dietedWeeks: r.goal === 'lose' || r.goal === 'recomp' ? r.dietedWeeks : 0,
      knownMaintenance: known,
      fat: null,
      excluded: [],
      unavailable: [],
      favorites: [],
    };
  })
  .filter((a) => startError(a) === null);

export const RUNS = { numRuns: 3000, seed: 83 };
/** Los mismos perfiles sirven para todas las reglas: armar cada plan una vez ahorra mucho. */
let sample: Promise<[NutriAnswers, NutriPlan][]> | undefined;

/** Revisa la regla en miles de perfiles y que de verdad se haya ejercido. */
export async function forAll(
  check: (a: NutriAnswers, plan: NutriPlan) => void,
  applies = (_a: NutriAnswers) => true,
) {
  sample ??= fc
    .sample(profile, RUNS)
    .then((list) => list.map((a) => [a, buildNutriPlan(a, { today: TODAY })]));
  let used = 0;
  for (const [a, plan] of await sample) {
    if (!applies(a)) continue;
    used += 1;
    try {
      check(a, plan);
    } catch (cause) {
      throw new Error(`Falla con este perfil: ${JSON.stringify(a)}`, { cause });
    }
  }
  expect(used).toBeGreaterThan(100);
}

export const losing = (a: NutriAnswers) => a.goal === 'lose' || a.goal === 'recomp';
export const days = (plan: NutriPlan) => [plan.targets.default, plan.targets.training, plan.targets.rest];
export const allTexts = (plan: NutriPlan) => [
  plan.name,
  ...[...plan.reasons, ...plan.tips].flatMap((r) => [r.title, r.text]),
  ...plan.supplements.flatMap((s) => [s.name, s.text]),
  ...plan.warnings,
];
