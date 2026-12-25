/**
 * Cómo viene hoy: la velocidad de una serie contra lo normal en esa persona con ese peso. No calcula
 * su máximo, porque por velocidad falla cerca de 10 % (docs/evidencia-tecnica.md). Puro.
 */
import { estimateOneRepMax } from '../prs/brzycki';
import { addDays } from '../stats/calendar';
import { minus, sameVariant, summary } from './compare';
import type { LoggedSet } from './log';

/** Un cambio menor es error de la medida; cerca de 5 % del máximo (Martínez-Cava 2020). */
export const CLEAR_CHANGE = 0.07;
/** De ahí mismo: lo que cambia la velocidad por cada 1 % del máximo. */
const PER_PERCENT = CLEAR_CHANGE / 5;
/** Más rápido que esto en un solo día es más fácil que falle la medida. */
const TOO_MUCH = 2 * CLEAR_CHANGE;
const WEEKS = 8;
const NEAR = 0.1;
const SMALLEST_JUMP_KG = 2.5;
const MIN_DAYS = 2;
const MOST_DAYS = 5;
/** Con menos peso manda la intención, no la fuerza. */
const HEAVY = 0.6;

/**
 * `unmeasured`: ninguna repetición se midió bien. `few`: faltan días grabados. `light`: pesaba poco.
 * `doubtful`: demasiada diferencia para creerla.
 */
export type TodayKind = 'slower' | 'faster' | 'usual' | 'doubtful' | 'unmeasured' | 'few' | 'light';

export interface TodayState {
  kind: TodayKind;
  /** m/s contra lo normal; negativo, más lento. null si no se comparó. */
  diff: number | null;
  /** Con cuántos días. */
  days: number;
}

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const half = sorted.length / 2;
  return (sorted[Math.floor(half)] + sorted[Math.ceil(half) - 1]) / 2;
}

/** Su máximo, por lo bajo: solo sirve para saber qué parte es cada peso. */
function strongest(sets: LoggedSet[]): number {
  return Math.max(...sets.map((set) => estimateOneRepMax(set.kg!, Math.min(summary(set).count, 10)) ?? set.kg!));
}

export function howToday(now: LoggedSet, log: LoggedSet[]): TodayState {
  const up = summary(now).up;
  if (now.kg === null || up === null) return { kind: 'unmeasured', diff: null, days: 0 };
  const kg = now.kg;
  const from = addDays(now.day, -7 * WEEKS);
  const recent = log.filter(
    (set) =>
      set.lift === now.lift && set.kg !== null && set.day >= from && set.day < now.day && summary(set).up !== null,
  );
  const max = strongest([now, ...recent]);
  if (kg < max * HEAVY) return { kind: 'light', diff: null, days: 0 };

  // De cada día, la mejor: la velocidad que habría dado con el peso de hoy.
  const byDay = new Map<string, number>();
  for (const set of recent) {
    if (Math.abs(set.kg! - kg) > Math.max(kg * NEAR, SMALLEST_JUMP_KG) || !sameVariant(now, set)) continue;
    const here = summary(set).up! + (((set.kg! - kg) / max) * 100) * PER_PERCENT;
    byDay.set(set.day, Math.max(here, byDay.get(set.day) ?? -Infinity));
  }
  const last = [...byDay].sort(([a], [b]) => b.localeCompare(a)).slice(0, MOST_DAYS);
  if (last.length < MIN_DAYS) return { kind: 'few', diff: null, days: last.length };

  const diff = minus(up, median(last.map(([, speed]) => speed)), 2);
  const kind =
    diff <= -CLEAR_CHANGE ? 'slower' : diff >= TOO_MUCH ? 'doubtful' : diff >= CLEAR_CHANGE ? 'faster' : 'usual';
  return { kind, diff, days: last.length };
}
