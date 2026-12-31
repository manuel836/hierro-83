/**
 * Cuánta agua le toca a cada quien. Puro. El agua que usa el cuerpo sale de la ecuación de Yamada et al.
 * (Science, 2022; 5,604 personas): peso, sexo, edad, actividad, clima y altitud. De ahí se quita lo que no
 * se bebe. Porqués en docs/superpowers/specs/2026-12-31-meta-agua-design.md.
 */
import { waterGoalMl } from '../calculators/calculators';
import { activityOf } from '../nutriplan/energy';
import type { NutriAnswers } from '../nutriplan/types';
import { daysBetween } from '../stats/calendar';

/** Lo que ya sabe el plan de comida; sin plan, se pregunta. */
export type WaterBasics = Pick<
  NutriAnswers,
  'sex' | 'age' | 'job' | 'steps' | 'cardio' | 'trainingDays' | 'trainingMinutes'
>;

/** Donde pasa la mayor parte del día, no la calle: con clima artificial casi no cambia. */
export type Heat = 'cool' | 'mild' | 'hot' | 'very-hot';
export type Air = 'dry' | 'normal' | 'humid';
export type Altitude = 'sea' | 'middle' | 'high';
/** Fruta, verdura, caldos y guisos: también traen agua. */
export type WetFood = 'little' | 'some' | 'plenty';
export type Sweat = 'little' | 'normal' | 'plenty';

/** Se pesó antes y después de entrenar: lo que sudó de verdad. */
export interface SweatTest {
  beforeKg: number;
  afterKg: number;
  drankMl: number;
  minutes: number;
}

export interface WaterAnswers {
  /** Solo lo que el plan de comida no sabe. */
  basics: WaterBasics | null;
  heat: Heat;
  air: Air;
  altitude: Altitude;
  food: WetFood;
  sweat: Sweat;
  test: SweatTest | null;
  /**
   * `ask`: su médico cuida sus líquidos y no trae una cantidad: la app no pone meta. Un número: la que le dieron.
   * Nunca se guarda por qué. null: la calcula la app.
   */
  doctor: number | 'ask' | null;
  /** El día que contestó: el clima cambia. */
  on: string;
}

/**
 * `general`: sin datos suyos; `plan`: con su plan de comida; `quiz`: contestó; `doctor`: se la dieron;
 * `check`: su plan lleva un cuidado de salud y aún no contesta si le limitan los líquidos.
 */
export type WaterSource = 'general' | 'plan' | 'quiz' | 'doctor' | 'check';

export interface WaterGoal {
  source: WaterSource;
  /** Lo que toca un día sin entrenar; null: sin meta. */
  baseMl: number | null;
  /** Lo que se suma el día que entrena. */
  trainingMl: number;
}

const HEAT_C: Record<Heat, number> = { cool: 15, mild: 22, hot: 28, 'very-hot': 33 };
const HUMIDITY: Record<Air, number> = { dry: 35, normal: 55, humid: 80 };
const ALTITUDE_M: Record<Altitude, number> = { sea: 0, middle: 1500, high: 2300 };
/** Las encuestas dan de 20 a 50 % (Yamada 2022); se usa la parte baja para no quedarse corto. */
const FOOD_SHARE: Record<WetFood, number> = { little: 0.2, some: 0.3, plenty: 0.4 };
/** Litros por hora en pesas. Práctico: en deportes de equipo son 0.8 a 0.95 (Barnes 2019) y en pesas, menos. */
const SWEAT_L_H: Record<Sweat, number> = { little: 0.3, normal: 0.5, plenty: 0.9 };
/** Del agua que usa el cuerpo, lo que entra por comida y bebida; el resto la hace o la respira. */
const INGESTED = 0.85;
/** Un país de desarrollo medio, en la escala del estudio: 0, 1 o 2. */
const DEVELOPMENT = 1;

const STEP_ML = 250;
const LEAST_ML = 1500;
const MOST_ML = 5000;
const MOST_TRAINING_ML = 1500;
/** Más que esto en una hora no es sudor: se pesó mal. */
const MOST_SWEAT_L_H = 3;
/** Después de esto se le pregunta si el clima sigue igual. */
export const STALE_DAYS = 90;

/** Lo que se supone de quien no ha contestado. */
export const USUAL: Pick<WaterAnswers, 'heat' | 'air' | 'altitude' | 'food' | 'sweat'> = {
  heat: 'mild',
  air: 'normal',
  altitude: 'sea',
  food: 'some',
  sweat: 'normal',
};

/** El agua que usa el cuerpo en un día, en ml (Yamada 2022, ecuación 1), sin ser atleta. */
export function waterTurnover(who: {
  pal: number;
  weightKg: number;
  sex: NutriAnswers['sex'];
  age: number;
  temperatureC: number;
  humidity: number;
  altitudeM: number;
  development: number;
}): number {
  const male = who.sex === 'male' ? 1 : who.sex === 'female' ? 0 : 0.5;
  return (
    1076 * who.pal +
    14.34 * who.weightKg +
    374.9 * male +
    5.823 * who.humidity +
    104.6 * who.development +
    0.4726 * who.altitudeM -
    0.3529 * who.age ** 2 +
    24.78 * who.age +
    1.865 * who.temperatureC ** 2 -
    19.66 * who.temperatureC -
    713.1
  );
}

/** Litros por hora según cómo cambió su peso; null si la cuenta no puede ser. */
export function sweatRate({ beforeKg, afterKg, drankMl, minutes }: SweatTest): number | null {
  if (!(minutes > 0)) return null;
  const rate = (beforeKg - afterKg + drankMl / 1000) / (minutes / 60);
  return rate >= 0 && rate <= MOST_SWEAT_L_H ? rate : null;
}

const rounded = (ml: number) => Math.round(ml / STEP_ML) * STEP_ML;
const within = (ml: number, least: number, most: number) => Math.min(most, Math.max(least, ml));

/**
 * La meta de cada quien. `plan`: lo que ya contestó en su plan de comida. `careful`: ese plan lleva un
 * cuidado de salud, sin decir cuál; hasta que conteste el cuestionario no hay meta.
 */
export function waterGoalOf(
  weightKg: number | null,
  plan: WaterBasics | null,
  answers: WaterAnswers | null,
  careful = false,
): WaterGoal {
  if (!answers && careful) return { source: 'check', baseMl: null, trainingMl: 0 };
  if (answers?.doctor === 'ask') return { source: 'doctor', baseMl: null, trainingMl: 0 };
  // La que le dieron ya es para todo el día: no se le suma nada.
  if (typeof answers?.doctor === 'number') return { source: 'doctor', baseMl: answers.doctor, trainingMl: 0 };
  const basics = plan ?? answers?.basics ?? null;
  if (!basics || !weightKg) {
    const ml = weightKg ? waterGoalMl(weightKg) : 2000;
    return { source: 'general', baseMl: within(rounded(ml), LEAST_ML, 3500), trainingMl: 0 };
  }
  const { heat, air, altitude, food, sweat } = answers ?? USUAL;
  const used = waterTurnover({
    // Lo que entrena va aparte, en su día.
    pal: activityOf({ ...basics, trainingDays: 0, trainingMinutes: 0 }).pal,
    weightKg,
    sex: basics.sex,
    age: basics.age,
    temperatureC: HEAT_C[heat],
    humidity: HUMIDITY[air],
    altitudeM: ALTITUDE_M[altitude],
    development: DEVELOPMENT,
  });
  const rate = (answers?.test ? sweatRate(answers.test) : null) ?? SWEAT_L_H[sweat];
  const hours = basics.trainingDays > 0 ? basics.trainingMinutes / 60 : 0;
  return {
    source: answers ? 'quiz' : 'plan',
    baseMl: within(rounded(used * INGESTED * (1 - FOOD_SHARE[food])), LEAST_ML, MOST_ML),
    trainingMl: within(rounded(rate * hours * 1000), 0, MOST_TRAINING_ML),
  };
}

/** La de hoy; null: sin meta. */
export const waterFor = ({ baseMl, trainingMl }: WaterGoal, trains: boolean): number | null =>
  baseMl === null ? null : baseMl + (trains ? trainingMl : 0);

/** La de un día cualquiera de su semana, para comparar promedios. */
export const usualWater = ({ baseMl, trainingMl }: WaterGoal, trainingDays: number): number | null =>
  baseMl === null ? null : Math.round(baseMl + (trainingMl * trainingDays) / 7);

/** Hace mucho que contestó: el clima pudo cambiar. La del médico no se toca. */
export const isStale = (answers: WaterAnswers | null, today: string): boolean =>
  answers !== null && answers.doctor === null && daysBetween(answers.on, today) >= STALE_DAYS;
