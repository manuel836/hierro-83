import type { Lift, LiftPoint } from '../stats/powerlifting';

export type { Lift, LiftPoint };
export const LIFTS: readonly Lift[] = ['squat', 'bench', 'deadlift'];
export const LIFT_NAME: Record<Lift, string> = {
  squat: 'Sentadilla',
  bench: 'Banca',
  deadlift: 'Peso muerto',
};

export interface Goal {
  lift: Lift;
  targetKg: number;
  /** AAAA-MM-DD. */
  dueOn: string;
  /** Desde cuándo cuenta. */
  setOn: string;
}

export type GoalState =
  /** Levantó ese peso después de ponerla. */
  | 'done'
  /** Pasó la fecha sin levantarlo. */
  | 'expired'
  /** Sin series recientes con qué estimar. */
  | 'nodata'
  /** Su máximo estimado ya llega; falta levantarlo. */
  | 'ready'
  | 'ontrack'
  /** Una serie casi al límite muestra que da menos de lo que tocaba. */
  | 'behind'
  /** No ha mostrado lo que tocaba, pero tampoco que no pueda. */
  | 'unproven';

export interface GoalView extends Goal {
  state: GoalState;
  /**
   * En `unproven`, por qué: le falta poco y cabe en el margen de error (`near`), le falta más y ninguna
   * serie casi al límite dice si lo da (`easy`), o ya llega a la meta y falta confirmarlo (`confirm`).
   */
  doubt: 'easy' | 'near' | 'confirm' | null;
  /** Su mejor máximo estimado del último ciclo; si después se midió, desde tres semanas antes de eso. */
  nowKg: number | null;
  /** De dónde partió. */
  start: LiftPoint | null;
  /** Lo que tocaba hoy en el camino recto. */
  expectedKg: number | null;
  /** Cuándo levantó el peso. */
  doneOn: string | null;
  /** Cuándo llegaría a su ritmo; null si no sube o todavía no se puede medir. */
  arrivesOn: string | null;
  /** Días que entrenó ese levantamiento en las últimas 4 semanas. */
  days: number;
  points: LiftPoint[];
}

/** Lo que cabe en un renglón de Hoy. */
export type GoalBrief = Omit<GoalView, 'points'>;

export interface GoalsState {
  today: string;
  goals: GoalView[];
  /** Para proponer una: su máximo estimado de hoy; null si no hay con qué. */
  now: Record<Lift, number | null>;
  bodyweightKg: number | null;
  /** El día de su competencia, si su programa lo tiene y no ha pasado. */
  meetOn: string | null;
}
