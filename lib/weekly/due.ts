/** Cuándo toca la revisión. El entreno marca el paso y la de comida lo espera. Puro. */
import { addDays, daysBetween } from '../stats/calendar';
import type { ReviewStatus } from './types';

/** Lo más que espera la de comida; al siguiente día se enseña sola. */
export const WAIT_DAYS = 6;

export interface TrainingPace {
  /** Hay una semana de entreno por contestar o decidir. */
  due: boolean;
  /** Último día que entrenó con su rutina. */
  lastDay: string | null;
}

export interface NutritionState {
  status: ReviewStatus;
  /** Semana del plan de comida, desde 1; null si no toca. */
  week: number | null;
  /** Cuándo toca la que sigue, a más tardar. */
  next: string;
}

/**
 * En qué va la semana del plan de comida. Lo que ya se contestó no espera. Lo demás se cuenta
 * desde la última que decidió: así, esperar un día de más no vuelve a empezar la espera.
 */
export function nutritionState(
  startedOn: string,
  reviews: { week: number; decided: boolean }[],
  training: TrainingPace | null,
  today: string,
): NutritionState {
  const days = daysBetween(startedOn, today);
  const week = Math.floor(days / 7);
  const next = addDays(startedOn, 7 * (week + 1));
  if (week < 1) return { status: 'none', week: null, next };
  const saved = reviews.find((r) => r.week === week);
  if (saved) return { status: saved.decided ? 'done' : 'suggestions', week, next };

  const last = Math.max(0, ...reviews.filter((r) => r.decided).map((r) => r.week));
  const late = days - 7 * (last + 1);
  const moving = !!training?.lastDay && training.lastDay > addDays(today, -7);
  return training && !training.due && moving && late < WAIT_DAYS
    ? { status: 'none', week: null, next: addDays(today, WAIT_DAYS - late) }
    : { status: 'questions', week, next };
}

export const isOpen = (status: ReviewStatus): boolean =>
  status === 'questions' || status === 'suggestions';

/** La de las dos juntas: con una sin contestar se pregunta otra vez, para decidirlas juntas. */
export function joinStatus(statuses: ReviewStatus[]): ReviewStatus {
  return (['questions', 'suggestions', 'done'] as const).find((s) => statuses.includes(s)) ?? 'none';
}
