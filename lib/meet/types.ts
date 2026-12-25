import type { Lift } from '../stats/powerlifting';
import type { PullStyle } from '../technique/types';

export type { Lift };
/** En el orden en que se compite. */
export const LIFTS: readonly Lift[] = ['squat', 'bench', 'deadlift'];
export const LIFT_NAME: Record<Lift, string> = {
  squat: 'Sentadilla',
  bench: 'Banca',
  deadlift: 'Peso muerto',
};

export type Three = [number, number, number];
/** Qué tanto quiere arriesgar. */
export type Style = 'safe' | 'normal' | 'bold';
/** Cómo salió: los tres primeros, si fue válido; los otros dos, por qué fue nulo. */
export type Feel = 'easy' | 'right' | 'hard' | 'strength' | 'technique';

export interface Attempt {
  kg: number;
  good: boolean;
  /** null: todavía no lo dice. */
  feel: Feel | null;
  /** ISO. */
  at: string;
  /** Ya dijo si las horas van así, o las corrigió a mano. */
  timed?: boolean;
  /** Minutos que se movió el horario porque lo dijo. */
  moved?: number;
}

export interface LiftDay {
  /** Su mejor marca con reglas de competencia. */
  bestKg: number;
  plan: Three;
  attempts: Attempt[];
  /** Lo que pidió para el que sigue; null, todavía no. */
  asked: number | null;
  /** Ya no hace más intentos aquí. */
  over: boolean;
  /** Series de calentamiento hechas. */
  warm: number;
}

export interface Clock {
  /** «10:00», cuando empieza el primer levantamiento. */
  startsAt: string;
  /** Levantadores de su grupo. */
  lifters: number;
  groups: number;
  /** El suyo, desde 1. */
  group: number;
  /** Cuántos pasan antes en la primera ronda. */
  before: number;
  /** Minutos que van tarde; negativos, adelantados. */
  late: number;
}

export interface Meet {
  /** También será el del entreno que queda en el historial. */
  id: string;
  /** AAAA-MM-DD. */
  date: string | null;
  style: Style;
  /** El que falta no lo compite. */
  lifts: Partial<Record<Lift, LiftDay>>;
  clock: Clock;
  /** Cómo hizo el peso muerto, si su programa no lo dice. */
  pull?: PullStyle;
  started: boolean;
  /** Ya es del historial: subió, o la libreta lo tiene guardado para subirlo. */
  saved: boolean;
}
