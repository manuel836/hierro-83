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

/** Mientras se escribe «14» se pasa por «1»: lo que no cabe se ajusta al usarlo, y al terminar sigue ahí. */
export const fit = (clock: Clock): Clock => ({
  ...clock,
  before: Math.min(clock.before, clock.lifters - 1),
  group: Math.min(clock.group, clock.groups),
});

function startOf({ startsAt, late }: Clock): number {
  const [hours, minutes] = startsAt.split(':').map(Number);
  return hours * 60 + minutes + late;
}

/** Cuándo empieza la primera ronda de su grupo. `order`: qué levantamiento es del día, desde 0. */
function roundAt(clock: Clock, order: number): number {
  const { lifters, groups, group } = fit(clock);
  const three = 3 * roundMin(lifters);
  return startOf(clock) + order * (groups * three + (groups > 1 ? 10 : 20)) + (group - 1) * three;
}

/** `number`: 1, 2 o 3. */
export function attemptAt(clock: Clock, order: number, number: number): number {
  return roundAt(clock, order) + (number - 1) * roundMin(clock.lifters) + fit(clock).before;
}

/** Hasta cuándo se puede cambiar con cuánto abre. Casi siempre cae antes de terminar de calentar. */
export const openerLimit = (clock: Clock, order: number): number => roundAt(clock, order) - 3;

/** Más diferencia que esto no es retraso: está ensayando, o lo anota mucho después. */
const BELIEVABLE_MIN = 180;

/** Minutos de una hora a otra, por el lado corto del reloj; null si no tienen que ver. */
export function apart(from: number, to: number): number | null {
  const off = ((((to - from + 720) % 1440) + 1440) % 1440) - 720;
  return Math.abs(off) > BELIEVABLE_MIN ? null : off;
}

/** El retraso, ya sumado a la hora de inicio: así se ve en el plan y ahí se corrige. */
export const foldLate = (clock: Clock): Clock => ({
  ...clock,
  startsAt: clockText(startOf(clock)).padStart(5, '0'),
  late: 0,
});

/** 605 → «10:05». */
export function clockText(minutes: number): string {
  const day = ((Math.round(minutes) % 1440) + 1440) % 1440;
  return `${Math.floor(day / 60)}:${String(day % 60).padStart(2, '0')}`;
}

export const minutesOf = (date: Date) => date.getHours() * 60 + date.getMinutes();
