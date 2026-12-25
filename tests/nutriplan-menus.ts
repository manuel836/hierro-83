/** Personas y días inventados que comparten las pruebas del menú. */
import * as fc from 'fast-check';
import { toAnswers, type Draft } from '../lib/nutriplan/draft';
import type { MenuContext } from '../lib/nutriplan/menu';
import { methodBlock, METHOD_ORDER } from '../lib/nutriplan/methods';
import { buildNutriPlan, startError } from '../lib/nutriplan/plan';
import { POOL } from '../lib/nutriplan/pool';
import type { Allergen, DayMenu, Diet, NutriAnswers } from '../lib/nutriplan/types';

export const TODAY = '2026-12-28';
export const addDays = (n: number) => new Date(Date.parse(`${TODAY}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);

export const profile = (over: Draft = {}): NutriAnswers =>
  toAnswers({
    goal: 'lose',
    sex: 'male',
    ageText: '32',
    heightText: '176',
    weightText: '90',
    trainingDays: 4,
    trainingMinutes: 60,
    trainTime: 'evening',
    meals: 4,
    ...over,
  });

export const context = (answers: NutriAnswers, date = TODAY): MenuContext => ({
  answers,
  date,
  target: buildNutriPlan(answers, { today: TODAY }).targets.default,
});

export const slugs = (menu: DayMenu) => menu.meals.flatMap((m) => m.items.map((i) => i.slug));

// ---------------------------------------------------------- Generadores

const ALLERGENS: Allergen[] = ['milk', 'lactose', 'gluten', 'egg', 'fish', 'shellfish', 'peanut', 'tree-nut', 'soy'];
const poolSlug = fc.constantFrom(...POOL.map((f) => f.slug));

const answersArb = (diets: Diet[], restricted: boolean): fc.Arbitrary<NutriAnswers> =>
  fc
    .record({
      goal: fc.constantFrom('lose', 'recomp', 'maintain', 'gain'),
      pace: fc.constantFrom('slow', 'normal', 'fast'),
      sex: fc.constantFrom('male', 'female'),
      age: fc.integer({ min: 18, max: 70 }),
      height: fc.integer({ min: 152, max: 192 }),
      bmi: fc.double({ min: 19, max: 38, noNaN: true }),
      trainingDays: fc.constantFrom(0, 2, 3, 4, 5, 6),
      trainTime: fc.constantFrom('fasted', 'morning', 'midday', 'evening', 'night', 'varies'),
      job: fc.constantFrom('sitting', 'standing', 'moving', 'heavy'),
      dayPattern: fc.constantFrom('same', 'training-more'),
      method: fc.constantFrom(...METHOD_ORDER),
      diet: fc.constantFrom(...diets),
      allergens: restricted ? fc.subarray(ALLERGENS, { maxLength: 3 }) : fc.constant([] as Allergen[]),
      excluded: restricted ? fc.array(poolSlug, { maxLength: 6 }) : fc.constant([] as string[]),
      unavailable: restricted ? fc.array(poolSlug, { maxLength: 4 }) : fc.constant([] as string[]),
      favorites: fc.array(poolSlug, { maxLength: 4 }),
      meals: fc.constantFrom(3, 4, 5, 6),
      hungry: fc.constantFrom('morning', 'afternoon', 'night', 'even'),
      cooking: fc.constantFrom('none', 'quick', 'cook'),
      budget: fc.constantFrom('tight', 'normal', 'free'),
      lowSodium: fc.boolean(),
    })
    .map((r) => {
      const weight = Math.min(140, Math.max(45, Math.round(r.bmi * (r.height / 100) ** 2)));
      const { age, height, bmi: _bmi, ...rest } = r;
      const method = methodBlock(r.method, { diet: r.diet, gentle: false }) ? 'flexible' : r.method;
      return toAnswers({
        ...(rest as Draft),
        method,
        ageText: String(age),
        heightText: String(height),
        weightText: String(weight),
      });
    })
    .filter((a) => startError(a) === null);

const dayArb = fc.integer({ min: 0, max: 400 }).map(addDays);

export const ctxArb = (diets: Diet[], restricted: boolean): fc.Arbitrary<MenuContext> =>
  fc
    .record({ answers: answersArb(diets, restricted), date: dayArb, kind: fc.constantFrom('training', 'rest') })
    .map(({ answers, date, kind }) => ({
      answers,
      date,
      target: buildNutriPlan(answers, { today: TODAY }).targets[kind as 'training' | 'rest'],
    }));

export const ALL: Diet[] = ['omnivore', 'pescatarian', 'vegetarian', 'vegan'];
