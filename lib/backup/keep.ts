/** Qué copias se quedan. Puro. */
import { dateParam, weekStartOf } from '../stats/calendar';

const DAYS = 7;
const WEEKS = 5;
const MONTHS = 12;

/** La más nueva de cada grupo, de los `count` más nuevos. `newest` viene de la más nueva a la más vieja. */
function newestOf(newest: string[], groupOf: (day: string) => string, count: number): string[] {
  const groups = new Map<string, string>();
  for (const day of newest) {
    const group = groupOf(day);
    if (!groups.has(group)) groups.set(group, day);
  }
  return [...groups.values()].slice(0, count);
}

/**
 * Las que sobran. Un día futuro (un reloj mal puesto) o un nombre raro ni se
 * borra ni ocupa el lugar de una buena.
 */
export function toDrop(days: string[], today: string): string[] {
  const newest = [...new Set(days)]
    .filter((day) => dateParam(day) !== null && day <= today)
    .sort()
    .reverse();
  const kept = new Set([
    ...newest.slice(0, DAYS),
    ...newestOf(newest, weekStartOf, WEEKS),
    ...newestOf(newest, (day) => day.slice(0, 7), MONTHS),
  ]);
  return newest.filter((day) => !kept.has(day));
}
