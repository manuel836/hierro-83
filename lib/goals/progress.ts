/**
 * Cómo va una meta. Puro. De dónde sale cada número: docs/evidencia-metas.md.
 *
 * Una serie lejos del fallo dice lo menos que da la persona, no lo más: con ella se puede saber que
 * va bien, pero nunca que va mal. Para eso hace falta una casi al límite.
 */
import { addDays, daysBetween } from '../stats/calendar';
import { estimateOneRepMax } from '../prs/brzycki';
import { liftTrend, type LiftSet } from '../stats/powerlifting';
import type { Goal, GoalState, GoalView, LiftPoint } from './types';

/** De dónde sale su mejor máximo: el último ciclo completo, con su pico. */
export const CYCLE_DAYS = 120;
/** Tras un mes sin entrenarlo, lo de antes ya no dice lo que da. */
const PAUSE_DAYS = 28;
/** Lo que vale para decirle que la intente, o que va abajo. */
const RECENT_DAYS = 42;
/** Lo de más de tres semanas antes de la última vez que se midió ya no cuenta: manda lo nuevo. */
const SETTLED_DAYS = 21;
/** Cuánto abajo del camino sigue siendo «a tiempo». */
const SLACK = 0.02;
/** Lo que cambia un máximo de un día a otro (Grgic 2020). */
const SWING = 0.04;
/** Hasta aquí el máximo se estima bien, contando las que quedaron (Reynolds 2006). */
const FEW_REPS = 6;
/** Después de estas series ya pesa el cansancio. */
const FRESH_SETS = 3;
/** Más reserva que esta se adivina mal (Halperin 2022). */
const FIRM_RIR = 3;
/** Con menos tiempo que esto no hay ritmo que medir. */
const PACE_DAYS = 21;
/** Más lejos que esto no se promete nada. */
const FAR_DAYS = 730;
const TRAINED_DAYS = 28;

const best = (sets: readonly LiftSet[]): number | null => {
  const kilos = liftTrend(sets).map(({ kg }) => kg);
  return kilos.length ? Math.max(...kilos) : null;
};

/** Las series que dicen lo que da ese día: del último ciclo y sin un mes de pausa en medio. */
function current(sets: readonly LiftSet[], day: string): LiftSet[] {
  const cycle = sets.filter(({ date }) => date > addDays(day, -CYCLE_DAYS) && date <= day);
  let since: string | null = null;
  for (const date of [...new Set(cycle.map((set) => set.date))].sort().reverse()) {
    if (daysBetween(date, since ?? day) > PAUSE_DAYS) break;
    since = date;
  }
  return since === null ? [] : cycle.filter(({ date }) => date >= since);
}

/** Su mejor máximo estimado ese día. */
export const bestOn = (sets: readonly LiftSet[], day: string): number | null => best(current(sets, day));

/** Al fallo o con 0 o 1 en reserva anotada, de pocas repeticiones y sin cansancio. */
const atLimit = ({ reps, rir, assumed, nth = 0 }: LiftSet) =>
  rir !== null && rir <= 1 && !assumed && nth < FRESH_SETS && reps >= 1 && reps + rir <= FEW_REPS;

/** Lo más que pudo dar en esa serie: casi al límite, una repetición más de las que cree (Halperin 2022). */
const most = (set: LiftSet) =>
  (atLimit(set) ? estimateOneRepMax(set.weightKg, set.reps + set.rir! + 1) : best([set])) ?? 0;

/** Lo que da sin suponer nada: pocas repeticiones, y la reserva solo si la anotó y fue poca. */
const proven = (sets: readonly LiftSet[]) =>
  best(
    sets
      .map((set) => (set.assumed || (set.rir ?? 0) > FIRM_RIR ? { ...set, rir: null } : set))
      .filter(({ reps, rir }) => reps + (rir ?? 0) <= FEW_REPS),
  ) ?? 0;

/** `sets`: las de ese levantamiento, desde un ciclo antes de ponerla. */
export function viewGoal(goal: Goal, sets: readonly LiftSet[], today: string): GoalView {
  const { targetKg, dueOn, setOn } = goal;
  const past = sets.filter(({ date }) => date <= today);
  const points = liftTrend(past);

  // El camino sale de lo mejor que daba al ponerla; sin series antes, de las del primer día que la entrene.
  const before = current(past, setOn);
  const first = best(before) === null ? points.find(({ date }) => date > setOn)?.date : setOn;
  const origin = first === setOn ? before : past.filter(({ date }) => date === first);
  const from = best(origin);
  const start: LiftPoint | null = from === null ? null : { date: first!, kg: from };
  /** Lo que tocaba ese día. Si partió de más arriba que la meta, lo que toca es la meta. */
  const expectedOn = (day: string): number | null => {
    if (!start) return null;
    const whole = daysBetween(start.date, dueOn);
    const part = whole > 0 ? Math.min(1, Math.max(0, daysBetween(start.date, day) / whole)) : 1;
    return Math.min(targetKg, start.kg + (targetKg - start.kg) * part);
  };
  const expectedKg = expectedOn(today);
  const gone = start ? daysBetween(start.date, today) : 0;

  // Mide una serie casi al límite, hecha después de ponerla y del ejercicio de donde sale el camino: sumo
  // y convencional, o con pausa y sin ella, no dan lo mismo.
  const main = origin.find((set) => best([set]) === from)?.exercise;
  const cycle = current(past, today);
  const tight = cycle.filter((set) => atLimit(set) && set.exercise === main && set.date > setOn);
  const measuredOn = tight.map(({ date }) => date).sort().at(-1);
  const mine = measuredOn ? cycle.filter(({ date }) => date > addDays(measuredOn, -SETTLED_DAYS)) : cycle;
  const nowKg = best(mine);
  const recent = addDays(today, -RECENT_DAYS);
  const lately = mine.filter(({ date }) => date > recent);

  const lifted = past.filter((set) => set.date >= setOn && set.reps >= 1 && set.weightKg >= targetKg - 1e-9);
  const doneOn = lifted.length ? lifted.map(({ date }) => date).sort()[0] : null;

  /** ¿Alguna pudo dar eso? Con lo que cambia un máximo de un día a otro a su favor. */
  const could = (some: readonly LiftSet[], kg: number | null) => some.some((set) => most(set) >= (kg ?? 0) * (1 - SWING));
  // Contra lo que tocaba el día que se midió: la de hace un mes no tenía que dar lo de hoy.
  const below = measuredOn !== undefined && measuredOn > recent && !could(mine, expectedOn(measuredOn));
  // Para intentarla: si la última vez que se midió no daba para tanto, solo vale lo que hizo después.
  const short = measuredOn !== undefined && !could(tight.filter(({ date }) => date === measuredOn), targetKg);
  const fit = proven(short ? lately.filter(({ date }) => date > measuredOn) : lately);

  const judge = (): [GoalState, GoalView['doubt']] => {
    if (doneOn !== null) return ['done', null];
    if (today > dueOn) return ['expired', null];
    if (nowKg === null || expectedKg === null) return ['nodata', null];
    if (below) return ['behind', null];
    if (fit >= targetKg) return ['ready', null];
    if (nowKg >= targetKg) return ['unproven', 'confirm'];
    if (nowKg >= expectedKg * (1 - SLACK)) return ['ontrack', null];
    return ['unproven', could(lately, expectedKg) ? 'near' : 'easy'];
  };
  const [state, doubt] = judge();

  const rise = start && nowKg !== null ? nowKg - start.kg : 0;
  const wait = nowKg !== null && gone >= PACE_DAYS && rise > 0 ? Math.ceil(((targetKg - nowKg) / rise) * gone) : null;
  const month = addDays(today, -TRAINED_DAYS);
  return {
    ...goal,
    state,
    doubt,
    nowKg,
    start,
    expectedKg,
    doneOn,
    arrivesOn: wait !== null && wait > 0 && wait <= FAR_DAYS ? addDays(today, wait) : null,
    days: new Set(past.filter(({ date }) => date > month).map(({ date }) => date)).size,
    points,
  };
}

/** Cumplida o vencida, en Hoy se ve dos semanas; en Progreso, hasta que ponga otra. */
const NEWS_DAYS = 14;
export const forToday = <T extends Pick<GoalView, 'state' | 'doneOn' | 'dueOn'>>(goals: readonly T[], today: string): T[] =>
  goals.filter(({ state, doneOn, dueOn }) => {
    const since = state === 'done' ? doneOn : state === 'expired' ? dueOn : null;
    return since === null || daysBetween(since, today) <= NEWS_DAYS;
  });
