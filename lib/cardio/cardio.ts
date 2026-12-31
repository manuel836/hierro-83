/** Cardio: qué se anota y qué dice de la semana. Puro. */
import { count, num } from '../format';
import type { Cardio } from '../nutriplan/types';
import { addDays, weekStartOf } from '../stats/calendar';

export const KINDS = ['caminata', 'correr', 'bici', 'eliptica', 'escaladora', 'remo', 'nadar', 'otro'] as const;
export type CardioKind = (typeof KINDS)[number];
export const KIND_NAMES: Record<CardioKind, string> = {
  caminata: 'Caminar',
  correr: 'Correr',
  bici: 'Bici',
  eliptica: 'Elíptica',
  escaladora: 'Escaladora',
  remo: 'Remo',
  nadar: 'Nadar',
  otro: 'Otro',
};

export const EFFORTS = ['easy', 'medium', 'hard'] as const;
export type CardioEffort = (typeof EFFORTS)[number];
/** La prueba de la plática, como la explican los CDC. */
export const EFFORT_NAMES: Record<CardioEffort, { label: string; hint: string }> = {
  easy: { label: 'Suave', hint: 'Puedo cantar' },
  medium: { label: 'Medio', hint: 'Platico, pero no canto' },
  hard: { label: 'Fuerte', hint: 'Solo digo unas palabras' },
};

export interface CardioLog {
  /** Lo pone el teléfono: reintentar no duplica. */
  id: string;
  /** AAAA-MM-DD local. */
  day: string;
  kind: CardioKind;
  minutes: number;
  effort: CardioEffort;
  km: number | null;
  /** Cuándo se anotó o corrigió (ISO): un cambio viejo no pisa a uno más nuevo. */
  at: string;
}

export const MAX_MINUTES = 600;
export const MAX_KM = 300;
/** Lo mínimo a la semana que recomienda la OMS (2020) en minutos medios; uno fuerte vale por dos. */
export const WEEK_GOAL = 150;

const worth: Record<CardioEffort, number> = { easy: 0, medium: 1, hard: 2 };
const total = (list: number[]) => list.reduce((sum, n) => sum + n, 0);

export interface CardioWeek {
  sessions: number;
  minutes: number;
  /** Los que cuentan para la referencia: lo suave no suma, lo fuerte vale doble. */
  counted: number;
}

const sumOf = (logs: CardioLog[]): CardioWeek => ({
  sessions: logs.length,
  minutes: total(logs.map((l) => l.minutes)),
  counted: total(logs.map((l) => l.minutes * worth[l.effort])),
});

/** De lunes a domingo, la semana de `today`. */
export function weekOf(logs: CardioLog[], today: string): CardioWeek {
  const monday = weekStartOf(today);
  return sumOf(logs.filter(({ day }) => day >= monday && day <= addDays(monday, 6)));
}

/** Los últimos 7 días, para la revisión; null sin cardio. */
export function lastWeek(logs: CardioLog[], today: string): CardioWeek | null {
  const week = sumOf(logs.filter(({ day }) => day > addDays(today, -7) && day <= today));
  return week.sessions ? week : null;
}

const WEEKS = 4;
const LEVELS: Cardio[] = ['none', 'light', 'medium', 'high', 'extreme'];
/** Horas por semana desde las que cada nivel queda corto, o hasta las que le sobra. */
const MORE: Partial<Record<Cardio, number>> = { none: 1, light: 3, medium: 5.5, high: 10.5 };
const LESS: Partial<Record<Cardio, number>> = { light: 0.5, medium: 2, high: 4.5, extreme: 9 };

const levelOf = (hours: number): Cardio =>
  hours > 10 ? 'extreme' : hours >= 5 ? 'high' : hours >= 2.5 ? 'medium' : hours >= 0.75 ? 'light' : 'none';

/** Las 4 semanas cerradas ayer. Sin caminatas: el plan de comida ya las cuenta en los pasos. */
function recent(logs: CardioLog[], today: string) {
  const from = addDays(today, -7 * WEEKS);
  const weeks = Array.from({ length: WEEKS }, (_, i) =>
    logs.filter(
      ({ day, kind }) => kind !== 'caminata' && day >= addDays(from, 7 * i) && day < addDays(from, 7 * (i + 1)),
    ),
  );
  return {
    from,
    logged: weeks.filter((week) => week.length > 0).length,
    hours: total(weeks.flat().map((l) => l.minutes)) / 60 / WEEKS,
  };
}

/** Más de 10 horas por semana: no se le propone comer de menos, diga lo que diga su plan. */
export function heavyCardio(logs: CardioLog[], today: string): boolean {
  const { hours, logged } = recent(logs, today);
  return logged >= WEEKS - 1 && levelOf(hours) === 'extreme';
}

export interface CardioDrift {
  /** Promedio por semana. */
  hours: number;
  level: Cardio;
  more: boolean;
}

/**
 * Si 4 semanas de registros ya no se parecen a lo que contestó en su plan de comida; null si sí o si
 * no se sabe. Un día sin anotar no es un día sin cardio: para decir «menos» pide registros en las
 * cuatro semanas, y para «más», en tres.
 */
export function driftOf(logs: CardioLog[], said: Cardio, startedOn: string, today: string): CardioDrift | null {
  const { from, logged, hours } = recent(logs, today);
  // Lo que contestó hace menos es más nuevo que el promedio.
  if (startedOn > from) return null;
  const more = hours >= (MORE[said] ?? Infinity);
  const less = hours <= (LESS[said] ?? -Infinity);
  if (!(more && logged >= WEEKS - 1) && !(less && logged === WEEKS)) return null;
  const level = levelOf(hours);
  return LEVELS.indexOf(level) === LEVELS.indexOf(said) ? null : { hours, level, more };
}

/** Días en que conviene separar el cardio: lo que se frenó en gente entrenada fue sentadilla y prensa. */
export const loadsLegs = (exercises: { slug: string }[]): boolean =>
  exercises.some(({ slug }) => /squat|deadlift|leg-press/.test(slug));

/** Le falta la pierna de hoy, ya la hizo o hoy no toca. */
export type LegDay = 'ahead' | 'done' | null;

interface Program {
  nextDay: { id: string; status: string; prescription: { slug: string }[] } | null;
  nextOn: string | null;
  doneToday?: { on: string; legs: boolean };
}

/** `finished`: lo que se terminó en este teléfono y el servidor todavía no sabe. */
export function legDay(program: Program | null, today: string, finished: (id: string) => boolean): LegDay {
  if (!program) return null;
  const { nextDay, nextOn, doneToday } = program;
  const done = doneToday?.on === today ? doneToday : null;
  const legs = nextDay !== null && loadsLegs(nextDay.prescription);
  if (done?.legs || (legs && finished(nextDay.id))) return 'done';
  if (!legs) return null;
  if (nextDay.status === 'in_progress') return 'ahead';
  return (nextOn === null ? !done : nextOn === today) ? 'ahead' : null;
}

/** «30 min · Medio · 5 km» */
export const detailOf = ({ minutes, effort, km }: CardioLog): string =>
  [`${minutes}\u00a0min`, EFFORT_NAMES[effort].label, ...(km ? [`${num(km)}\u00a0km`] : [])].join(' · ');

export const cardioLine = ({ sessions, minutes }: CardioWeek): string =>
  `Hiciste ${num(minutes, 0)}\u00a0min de cardio en ${count(sessions, 'sesión', 'sesiones')}.`;
