/** Tipos de los programas de fuerza (columnas jsonb de la migración 0006). */

import type { PlannerAnswers } from '../planner/types';

/** Levantamientos con máximo de entrenamiento: slugs de la biblioteca. */
export const MAIN_LIFTS = ['squat', 'bench-press', 'deadlift', 'ohp'] as const;
export type MainLift = (typeof MAIN_LIFTS)[number];

/** Una serie prevista. weightKg null = peso libre, guiado por el RIR. */
export interface PlannedSet {
  reps: number;
  repsMax?: number | null;
  weightKg: number | null;
  /** Porcentaje del máximo de entrenamiento, para mostrarlo. */
  pct?: number | null;
  rir?: number | null;
  /** «+»: tantas repeticiones buenas como se pueda. */
  amrap?: boolean;
  /** Semana de descarga: no se progresa ni cuenta para las tendencias. */
  deload?: boolean;
}

export interface PrescribedExercise {
  slug: string;
  name: string;
  sets: PlannedSet[];
  restS: number;
  notes?: string;
}

/** programs.config */
export interface ProgramConfig {
  /** Máximo de entrenamiento por levantamiento, en kg. */
  trainingMax: Partial<Record<MainLift, number>>;
  /** Incremento mínimo de carga, en kg. */
  roundTo: number;
  cycle: number;
  /**
   * Día de la semana de cada sesión, en su orden (0 = lunes). Solo si la persona repartió
   * su semana: entonces toca la del día, no la siguiente.
   */
  weekdays?: number[];
  /** Respuestas del cuestionario, en las rutinas personalizadas. */
  planner?: PlannerAnswers;
}
