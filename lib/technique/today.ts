/**
 * Cómo viene hoy: la velocidad de una serie contra lo normal en esa persona con ese peso. No calcula
 * su máximo, porque por velocidad falla cerca de 10 % (docs/evidencia-tecnica.md). Puro.
 */
import { estimateOneRepMax } from '../prs/brzycki';
import { addDays } from '../stats/calendar';
import { DEPTH_CHANGE, minus, range, SAME_RANGE, summary } from './compare';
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
/** Segundos abajo desde los que es pausa (advice.ts). */
const PAUSE_S = 0.3;
/** Para creer que viene más fuerte: un recorrido un poco corto también sube más rápido. */
const SHORTER = 0.06;

/**
 * `unmeasured`: sus primeras repeticiones no se midieron bien. `few`: faltan días grabados.
 * `different`: los hay, pero con otro recorrido. `light`: pesaba poco. `doubtful`: demasiada
 * diferencia para creerla.
 */
export type TodayKind =
  | 'slower'
  | 'faster'
  | 'usual'
  | 'doubtful'
  | 'unmeasured'
  | 'few'
  | 'different'
  | 'light';

export interface TodayState {
  kind: TodayKind;
  /** m/s contra lo normal; negativo, más lento. null si no se comparó. */
  diff: number | null;
  /** Con cuántos días. */
  days: number;
}

/**
 * La mejor repetición completa y bien medida: una corta sube más rápido sin más fuerza. null si no lo
 * fue ninguna de las dos primeras, porque en las demás ya pesa el cansancio.
 */
function speedOf({ reps }: LoggedSet): number | null {
  if (!reps.slice(0, 2).some(({ mark }) => mark === null)) return null;
  return Math.max(...reps.filter(({ mark }) => mark === null).map(({ up }) => up));
}

/** Con otro recorrido, otra profundidad o sin la pausa, la misma fuerza da otra velocidad. */
function sameMove(now: LoggedSet, set: LoggedSet): boolean {
  const [mine, other] = [summary(now), summary(set)];
  const off = (a: number | null, b: number | null) => (a === null || b === null ? 0 : Math.abs(a - b));
  const onlyOnePaused =
    off(mine.pause, other.pause) >= PAUSE_S && Math.min(mine.pause ?? 0, other.pause ?? 0) < PAUSE_S;
  return (
    off(range(now), range(set)) <= (range(now) ?? 0) * SAME_RANGE &&
    off(mine.depth, other.depth) < DEPTH_CHANGE &&
    !onlyOnePaused
  );
}

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const half = (sorted.length - 1) / 2;
  return (sorted[Math.floor(half)] + sorted[Math.ceil(half)]) / 2;
}

/** Su máximo, por lo bajo: solo sirve para saber qué parte es cada peso. */
function strongest(sets: LoggedSet[]): number {
  return Math.max(...sets.map((set) => estimateOneRepMax(set.kg!, Math.min(summary(set).count, 10)) ?? set.kg!));
}

/** `known`: el máximo que se sepa por otro lado; pudo no haber grabado nada pesado. */
export function howToday(now: LoggedSet, log: LoggedSet[], known = 0): TodayState {
  const up = speedOf(now);
  if (now.kg === null || up === null) return { kind: 'unmeasured', diff: null, days: 0 };
  const kg = now.kg;
  const from = addDays(now.day, -7 * WEEKS);
  const recent = log.filter(
    (set) => set.lift === now.lift && set.kg !== null && set.day >= from && set.day < now.day && speedOf(set) !== null,
  );
  const max = Math.max(known, strongest([now, ...recent]));
  if (kg < max * HEAVY) return { kind: 'light', diff: null, days: 0 };

  const near = recent.filter((set) => Math.abs(set.kg! - kg) <= Math.max(kg * NEAR, SMALLEST_JUMP_KG));
  // De cada día, la mejor: la velocidad que habría dado con el peso de hoy.
  const alike = near.filter((set) => sameMove(now, set));
  const byDay = new Map<string, number>();
  for (const set of alike) {
    const here = speedOf(set)! + (((set.kg! - kg) / max) * 100) * PER_PERCENT;
    byDay.set(set.day, Math.max(here, byDay.get(set.day) ?? -Infinity));
  }
  const last = [...byDay].sort(([a], [b]) => b.localeCompare(a)).slice(0, MOST_DAYS);
  if (last.length < MIN_DAYS) {
    const enough = new Set(near.map(({ day }) => day)).size >= MIN_DAYS;
    return { kind: enough ? 'different' : 'few', diff: null, days: last.length };
  }

  const speeds = last.map(([, speed]) => speed);
  // Con dos días tiene que salirse de los dos: así uno malo no decide solo.
  const [low, high] = speeds.length > 2 ? [median(speeds), median(speeds)] : [Math.min(...speeds), Math.max(...speeds)];
  const diff = minus(up, up < low ? low : up > high ? high : up, 2);
  const days = last.length;
  if (diff >= CLEAR_CHANGE && range(now)! < median(alike.map((set) => range(set)!)) * (1 - SHORTER)) {
    return { kind: 'different', diff: null, days };
  }
  const kind =
    diff <= -CLEAR_CHANGE ? 'slower' : diff >= TOO_MUCH ? 'doubtful' : diff >= CLEAR_CHANGE ? 'faster' : 'usual';
  return { kind, diff, days };
}
