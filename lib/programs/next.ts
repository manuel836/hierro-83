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
  const last = done.at(-1);
  // El día que le tocaba a la última, el más cercano a cuando la hizo: pudo adelantarla.
  const due = last?.doneOn
    ? addDays(last.doneOn, ((weekdays[last.day - 1] - weekdayOf(last.doneOn) + 10) % 7) - 3)
    : null;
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
