/**
 * Qué sesión del programa toca. Donde la persona repartió su semana manda el calendario;
 * en los demás programas, el orden. Puro.
 */
import { addDays } from '../stats/calendar';

interface Day {
  week: number;
  day: number;
  status: 'pending' | 'in_progress' | 'done';
  /** Fecha local en que se hizo. */
  doneOn?: string | null;
}

/** 0 = lunes. */
export const weekdayOf = (date: string): number =>
  (new Date(`${date}T00:00:00Z`).getUTCDay() + 6) % 7;

/** Los días que entrena, desde el primero que le toca al empezar. */
export function orderFrom(weekdays: readonly number[], start: string): number[] {
  const wait = (day: number) => (day - weekdayOf(start) + 7) % 7;
  return [...weekdays].sort((a, b) => wait(a) - wait(b));
}

/**
 * El día que le tocaba a la última: el más cercano a cuando la hizo, porque pudo adelantarla
 * o hacerla tarde, y siempre después del que le tocaba a la anterior.
 */
function dueOf(made: readonly Day[], weekdays: readonly number[]): string | null {
  let due: string | null = null;
  for (const { day, doneOn } of made) {
    if (!doneOn) continue;
    let on = addDays(doneOn, ((weekdays[day - 1] - weekdayOf(doneOn) + 10) % 7) - 3);
    while (due !== null && on <= due) on = addDays(on, 7);
    due = on;
  }
  return due;
}

/**
 * Lo que sigue y qué día toca. `weekdays` trae el día de la semana de cada sesión, en el
 * orden del programa; sin él, `on` es null y sigue la primera sin hacer.
 */
export function nextUp<T extends Day>(
  days: readonly T[],
  weekdays: readonly number[] | undefined,
  today: string,
): { day: T; on: string | null } | null {
  const first = days.find((d) => d.status !== 'done');
  if (!first) return null;
  if (!weekdays?.length) return { day: first, on: null };
  const open = days.find((d) => d.status === 'in_progress');
  if (open) return { day: open, on: today };

  const done = days.filter((d) => d.status === 'done');
  // Una sesión suelta de más adelante no mueve el programa: cuentan las semanas empezadas
  // sin saltarse ninguna.
  let reached = 0;
  while (done.some((d) => d.week === reached + 1)) reached += 1;
  const made = done.filter((d) => d.week <= reached);
  const last = made.at(-1);
  const due = dueOf(made, weekdays);
  const start = done.some((d) => d.doneOn === today) ? addDays(today, 1) : today;
  for (let i = 0; i < 14; i++) {
    const on = addDays(start, i);
    const number = weekdays.indexOf(weekdayOf(on)) + 1;
    if (number === 0) continue;
    const ahead = last !== undefined && due !== null && on <= due;
    const week = !last ? 1 : ahead || number > last.day ? last.week : last.week + 1;
    const day = days.find((d) => d.week === week && d.day === number);
    if (day?.status === 'pending') return { day, on };
    // La de hoy ya la había adelantado: se ofrece la que dejó en su lugar.
    const swapped = ahead && days.find((d) => d.week === week && d.status === 'pending' && d.day < last.day);
    if (swapped) return { day: swapped, on };
  }
  // Se acabó el calendario: quedan las que se saltó.
  return { day: first, on: null };
}

/** Lo que toca en los próximos días, fecha por fecha: el teléfono lo guarda por si no hay señal. */
export function comingUp<T extends Day>(
  days: readonly T[],
  weekdays: readonly number[] | undefined,
  today: string,
): { day: T; on: string }[] {
  const coming = new Map<T, string>();
  for (let i = 0; i < 7; i++) {
    const next = nextUp(days, weekdays, addDays(today, i));
    if (next?.on && !coming.has(next.day)) coming.set(next.day, next.on);
  }
  return [...coming].map(([day, on]) => ({ day, on }));
}

interface Facing<T> {
  nextDay: T | null;
  nextOn: string | null;
  coming?: { day: T; on: string }[];
}

/** Lo de esta fecha, según el teléfono: su copia puede ser de hace días. */
export function facing<T extends { id: string }, P extends Facing<T>>(
  program: P,
  date: string,
  finished: (dayId: string) => boolean,
): P {
  const next = program.coming?.find(({ day, on }) => on >= date && !finished(day.id));
  return next ? { ...program, nextDay: next.day, nextOn: next.on } : program;
}
