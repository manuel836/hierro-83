/** El cuestionario de agua: sus opciones, lo que lleva contestado y lo que se manda. Puro. */
import { parseNumber } from '../../lib/format';
import { inRange } from '../../lib/nutriplan/draft';
import type { NutriAnswers } from '../../lib/nutriplan/types';
import {
  sweatRate,
  USUAL,
  type Air,
  type Altitude,
  type Heat,
  type Sweat,
  type SweatTest,
  type WaterAnswers,
  type WaterBasics,
  type WetFood,
} from '../../lib/wellbeing/water';
import type { Option } from '../planner/OptionList';

export type Health = 'no' | 'amount' | 'none';

export const HEALTH: Option<Health>[] = [
  { value: 'no', label: 'No' },
  { value: 'amount', label: 'Sí, y me dieron una cantidad' },
  { value: 'none', label: 'Sí, pero no tengo una cantidad' },
];
export const HEATS: Option<Heat>[] = [
  { value: 'cool', label: 'Fresco', hint: 'Menos de 18 °C' },
  { value: 'mild', label: 'Templado o con aire acondicionado', hint: '18 a 25 °C' },
  { value: 'hot', label: 'Caluroso', hint: '26 a 30 °C' },
  { value: 'very-hot', label: 'Muy caluroso', hint: 'Más de 30 °C' },
];
export const AIRS: Option<Air>[] = [
  { value: 'dry', label: 'Seco' },
  { value: 'normal', label: 'Normal' },
  { value: 'humid', label: 'Húmedo' },
];
export const ALTITUDES: Option<Altitude>[] = [
  { value: 'sea', label: 'Nivel del mar o poco', hint: 'Menos de 1,000 m' },
  { value: 'middle', label: 'Medio', hint: '1,000 a 2,000 m, como Guadalajara' },
  { value: 'high', label: 'Alto', hint: 'Más de 2,000 m, como la Ciudad de México o Toluca' },
];
export const FOODS: Option<WetFood>[] = [
  { value: 'little', label: 'Poca' },
  { value: 'some', label: 'Regular' },
  { value: 'plenty', label: 'Mucha' },
];
export const SWEATS: Option<Sweat>[] = [
  { value: 'little', label: 'Poco' },
  { value: 'normal', label: 'Normal' },
  { value: 'plenty', label: 'Mucho', hint: 'Acabo empapado' },
];

/** Los litros que puede haber dado un médico. */
export const DOCTOR_L = [0.5, 6] as const;

/** Los mismos límites que valida el servidor (lib/validation/wellbeing.ts). */
export const AGE = [18, 100] as const;
const SCALE_KG = [25, 350] as const;
const MOST_CHANGE_KG = 6;
const DRANK_ML = [0, 5000] as const;
const LEAST_DRANK_ML = 50;
const TEST_MINUTES = [15, 300] as const;

export interface TestDraft {
  before: string;
  after: string;
  drank: string;
  minutes: string;
}

export const EMPTY_TEST: TestDraft = { before: '', after: '', drank: '', minutes: '' };

/** Lo que va contestado; null o vacío: todavía no. */
export interface Draft {
  health: Health | null;
  liters: string;
  sex: NutriAnswers['sex'] | null;
  age: string;
  job: NutriAnswers['job'] | null;
  steps: NutriAnswers['steps'] | null;
  cardio: NutriAnswers['cardio'] | null;
  days: NutriAnswers['trainingDays'] | null;
  minutes: NutriAnswers['trainingMinutes'] | null;
  heat: Heat | null;
  air: Air | null;
  altitude: Altitude | null;
  food: WetFood | null;
  sweat: Sweat | null;
  test: TestDraft;
}

const EMPTY: Draft = {
  health: null,
  liters: '',
  sex: null,
  age: '',
  job: null,
  steps: null,
  cardio: null,
  days: null,
  minutes: null,
  heat: null,
  air: null,
  altitude: null,
  food: null,
  sweat: null,
  test: EMPTY_TEST,
};

/** Lo que ya contestó, para no preguntarlo en blanco. */
export function draftOf(answers: WaterAnswers | null): Draft {
  if (!answers) return EMPTY;
  // Con la respuesta del médico, lo demás se mandó sin preguntarlo: no se marca.
  if (answers.doctor === 'ask') return { ...EMPTY, health: 'none' };
  if (answers.doctor !== null) return { ...EMPTY, health: 'amount', liters: String(answers.doctor / 1000) };
  const { basics, test, heat, air, altitude, food, sweat } = answers;
  return {
    ...EMPTY,
    health: 'no',
    heat,
    air,
    altitude,
    food,
    sweat,
    ...(basics && {
      sex: basics.sex,
      age: String(basics.age),
      job: basics.job,
      steps: basics.steps,
      cardio: basics.cardio,
      days: basics.trainingDays,
      minutes: basics.trainingMinutes || null,
    }),
    test: test
      ? {
          before: String(test.beforeKg),
          after: String(test.afterKg),
          drank: String(test.drankMl),
          minutes: String(test.minutes),
        }
      : EMPTY_TEST,
  };
}

export const litersOk = (text: string): boolean => inRange(parseNumber(text), DOCTOR_L);
export const ageOk = (text: string): boolean => inRange(parseNumber(text), AGE);

function basicsOf({ sex, age, job, steps, cardio, days, minutes }: Draft): WaterBasics | null {
  if (!sex || !ageOk(age) || !job || !steps || !cardio || days === null) return null;
  if (days > 0 && !minutes) return null;
  return {
    sex,
    age: Math.floor(parseNumber(age)),
    job,
    steps,
    cardio,
    trainingDays: days,
    trainingMinutes: days === 0 ? 0 : minutes!,
  };
}

export const trains = (draft: Draft, plan: WaterBasics | null): boolean =>
  ((plan ? plan.trainingDays : draft.days) ?? 0) > 0;

/** La prueba de sudor: vacía, a medias, imposible o buena. */
export function sweatTestOf({ before, after, drank, minutes }: TestDraft):
  | { state: 'empty' | 'partial' | 'wrong' }
  | { state: 'ok'; test: SweatTest; rate: number } {
  const texts = [before, after, drank, minutes];
  if (texts.every((text) => !text.trim())) return { state: 'empty' };
  if (texts.some((text) => !text.trim())) return { state: 'partial' };
  const test: SweatTest = {
    beforeKg: parseNumber(before),
    afterKg: parseNumber(after),
    drankMl: Math.round(parseNumber(drank)),
    minutes: Math.round(parseNumber(minutes)),
  };
  const fine =
    inRange(test.beforeKg, SCALE_KG) &&
    inRange(test.afterKg, SCALE_KG) &&
    Math.abs(test.beforeKg - test.afterKg) <= MOST_CHANGE_KG &&
    inRange(test.drankMl, DRANK_ML) &&
    // «1.5» son litros, no mililitros.
    (parseNumber(drank) === 0 || parseNumber(drank) >= LEAST_DRANK_ML) &&
    inRange(test.minutes, TEST_MINUTES);
  const rate = fine ? sweatRate(test) : null;
  return rate === null ? { state: 'wrong' } : { state: 'ok', test, rate };
}

function testOf(draft: Draft, plan: WaterBasics | null): SweatTest | null {
  const read = sweatTestOf(draft.test);
  return trains(draft, plan) && read.state === 'ok' ? read.test : null;
}

/** Con lo que lleva, para enseñar la meta mientras contesta. null: falta la de salud. */
export function previewOf(draft: Draft, plan: WaterBasics | null): WaterAnswers | null {
  const rest = { ...USUAL, basics: null, test: null, on: '' };
  if (draft.health === null) return null;
  if (draft.health === 'none') return { ...rest, doctor: 'ask' };
  if (draft.health === 'amount') {
    return litersOk(draft.liters) ? { ...rest, doctor: Math.round(parseNumber(draft.liters) * 1000) } : null;
  }
  return {
    basics: plan ? null : basicsOf(draft),
    heat: draft.heat ?? USUAL.heat,
    air: draft.air ?? USUAL.air,
    altitude: draft.altitude ?? USUAL.altitude,
    food: draft.food ?? USUAL.food,
    sweat: draft.sweat ?? USUAL.sweat,
    test: testOf(draft, plan),
    doctor: null,
    on: '',
  };
}

/** Lo que se manda; null: todavía falta algo. */
export function answersOf(draft: Draft, plan: WaterBasics | null): Omit<WaterAnswers, 'on'> | null {
  const preview = previewOf(draft, plan);
  if (!preview) return null;
  const { on: _on, ...answers } = preview;
  if (answers.doctor !== null) return answers;
  if (!plan && !answers.basics) return null;
  if (!draft.heat || !draft.air || !draft.altitude || !draft.food) return null;
  if (trains(draft, plan) && !draft.sweat) return null;
  return answers;
}
