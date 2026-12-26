/** Cuándo toca la revisión. El entreno marca el paso y la de comida lo espera. Puro. */
import { addDays, daysBetween } from '../stats/calendar';
import type { ReviewStatus } from './types';

/** Cada cuánto toca la de comida, desde la última que decidió. */
export const EVERY_DAYS = 7;
/** Lo más que espera al entreno; al siguiente día se enseña sola. */
export const WAIT_DAYS = 6;
/** Si el entreno se cierra antes, lo acompaña desde aquí: con menos días no hay qué juzgar. */
export const SOONEST_DAYS = 5;

export interface TrainingPace {
  /** Hay una semana de entreno por contestar o decidir. */
  due: boolean;
  /** Último día que entrenó con su rutina. */
  lastDay: string | null;
}

/** Una revisión de comida guardada, de la semana más vieja a la más nueva. */
export interface FoodReview {
  week: number;
  decided: boolean;
  /** false: algo falló al guardarla; se vuelve a preguntar con su mismo número. */
  answered: boolean;
  /** Fecha local en que se decidió o, sin decidir, en que se contestó. */
  on: string;
}

export interface NutritionState {
  status: ReviewStatus;
  /** Con qué semana del plan se guarda; null si no toca. */
  week: number | null;
  /** Cuándo toca la que sigue, a más tardar. */
  next: string;
}

/**
 * En qué va la revisión de comida. Los días se cuentan desde que se decidió la última y no por
 * semanas de calendario: así nunca salen dos casi seguidas, cada una con su ajuste.
 */
export function nutritionState(
  startedOn: string,
  reviews: FoodReview[],
  training: TrainingPace | null,
  today: string,
): NutritionState {
  const latest = reviews.filter((r) => r.answered).at(-1);
  if (latest && !latest.decided && daysBetween(latest.on, today) < EVERY_DAYS) {
    return { status: 'suggestions', week: latest.week, next: addDays(latest.on, EVERY_DAYS) };
  }
  const last = reviews.filter((r) => r.decided).at(-1);
  const from = last?.on ?? startedOn;
  const since = daysBetween(from, today);
  const next = addDays(from, EVERY_DAYS);
  if (since < (last && training?.due ? SOONEST_DAYS : EVERY_DAYS)) {
    return last ? { status: 'done', week: last.week, next } : { status: 'none', week: null, next };
  }
  const moving = !!training?.lastDay && training.lastDay > addDays(today, -7);
  if (training && !training.due && moving && since < EVERY_DAYS + WAIT_DAYS) {
    return { status: 'none', week: null, next: addDays(from, EVERY_DAYS + WAIT_DAYS) };
  }
  const half = reviews.find((r) => !r.answered && r.week > (latest?.week ?? 0));
  const week =
    half?.week ?? Math.max(Math.floor(daysBetween(startedOn, today) / 7), (latest?.week ?? 0) + 1);
  return { status: 'questions', week, next };
}

export const isOpen = (status: ReviewStatus): boolean =>
  status === 'questions' || status === 'suggestions';

/** La de las dos juntas: con una sin contestar se pregunta otra vez, para decidirlas juntas. */
export function joinStatus(statuses: ReviewStatus[]): ReviewStatus {
  return (['questions', 'suggestions', 'done'] as const).find((s) => statuses.includes(s)) ?? 'none';
}
