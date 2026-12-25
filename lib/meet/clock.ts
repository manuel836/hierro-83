/**
 * A qué hora toca cada intento y cada serie de calentamiento. Puro, en minutos desde la medianoche.
 * Los descansos son del reglamento de la IPF; el minuto por intento y las series, criterio práctico.
 */
import type { Clock, Lift } from './types';

const BAR_KG = 20;
/** En la sala de calentar se comparte la barra: con saltos de 5 kg se cambian menos discos. */
const WARM_STEP_KG = 5;
/** Suave: moderado, restó fuerza (Barroso 2013). */
export const EASY_MIN = 15;

/** Parte de su primer intento (0, la barra sola), repeticiones y minutos antes de que le toque. */
const RAMP: Record<Lift, [number, number, number][]> = {
  squat: [[0, 8, 27], [0.4, 5, 23], [0.55, 3, 19], [0.7, 2, 15], [0.82, 1, 11], [0.92, 1, 7]],
  bench: [[0, 8, 23], [0.5, 5, 19], [0.7, 3, 15], [0.82, 1, 11], [0.92, 1, 7]],
  deadlift: [[0.4, 5, 19], [0.6, 3, 15], [0.75, 1, 11], [0.9, 1, 7]],
};

export interface WarmSet {
  kg: number;
  reps: number;
  /** Minutos antes del primer intento. */
  before: number;
}

export function warmupSets(lift: Lift, openerKg: number): WarmSet[] {
  const sets: WarmSet[] = [];
  for (const [part, reps, before] of RAMP[lift]) {
    const kg = Math.max(BAR_KG, Math.floor((openerKg * part) / WARM_STEP_KG) * WARM_STEP_KG);
    if (kg > (sets.at(-1)?.kg ?? 0) && kg < openerKg) sets.push({ kg, reps, before });
  }
  return sets;
}

/** Con menos de seis, el reglamento agrega hasta tres minutos por ronda. */
const roundMin = (lifters: number) => (lifters >= 6 ? lifters : Math.min(6, lifters + 3));

/** `order`: qué levantamiento es del día, desde 0. `number`: 1, 2 o 3. */
export function attemptAt(clock: Clock, order: number, number: number): number {
  const [hours, minutes] = clock.startsAt.split(':').map(Number);
  const round = roundMin(clock.lifters);
  const rest = clock.groups > 1 ? 10 : 20;
  return (
    hours * 60 +
    minutes +
    clock.late +
    order * (clock.groups * 3 * round + rest) +
    (clock.group - 1) * 3 * round +
    (number - 1) * round +
    clock.before
  );
}

/** Más diferencia que esto no es retraso: lo está anotando después. */
const BELIEVABLE_MIN = 45;

/** Las horas que faltan se corrigen con la de este intento. */
export function resync(clock: Clock, order: number, number: number, nowMin: number): Clock {
  const off = nowMin - attemptAt(clock, order, number);
  return Math.abs(off) > BELIEVABLE_MIN ? clock : { ...clock, late: clock.late + off };
}

/** 605 → «10:05». */
export function clockText(minutes: number): string {
  const day = ((Math.round(minutes) % 1440) + 1440) % 1440;
  return `${Math.floor(day / 60)}:${String(day % 60).padStart(2, '0')}`;
}

export const minutesOf = (date: Date) => date.getHours() * 60 + date.getMinutes();
