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

  const before = bestOn(past, setOn);
  // Sin series antes de ponerla, el camino sale de la primera que haga.
  const start: LiftPoint | null =
    before === null ? (points.find(({ date }) => date > setOn) ?? null) : { date: setOn, kg: before };
  /** Lo que tocaba ese día. Si partió de más arriba que la meta, lo que toca es la meta. */
  const expectedOn = (day: string): number | null => {
    if (!start) return null;
    const whole = daysBetween(start.date, dueOn);
    const part = whole > 0 ? Math.min(1, Math.max(0, daysBetween(start.date, day) / whole)) : 1;
    return Math.min(targetKg, start.kg + (targetKg - start.kg) * part);
  };
  const expectedKg = expectedOn(today);
  const gone = start ? daysBetween(start.date, today) : 0;

  const mine = current(past, today);
  const shown = best(mine);
  const lately = mine.filter(({ date }) => date > addDays(today, -RECENT_DAYS));

  const lifted = past.filter((set) => set.date >= setOn && set.reps >= 1 && set.weightKg >= targetKg - 1e-9);
  const doneOn = lifted.length ? lifted.map(({ date }) => date).sort()[0] : null;

  /** En estas semanas, ¿alguna serie pudo dar lo que tocaba ese día? */
  const reached = (day: string) => lately.some((set) => most(set) >= (expectedOn(day) ?? 0) * (1 - SWING));
  // Sumo y convencional, o con pausa y sin ella, no dan lo mismo: solo la que le da su mejor máximo
  // puede decir que va abajo. Y nada de antes de ponerla.
  const main = mine.find((set) => best([set]) === shown)?.exercise;
  const tight = lately.filter((set) => atLimit(set) && set.exercise === main && set.date > setOn);
  // Contra lo que tocaba la última vez que se midió: la de hace un mes no tenía que dar lo de hoy.
  const measuredOn = tight.map(({ date }) => date).sort().at(-1);
  const below = measuredOn !== undefined && !reached(measuredOn);

  const judge = (): [GoalState, GoalView['doubt']] => {
    if (doneOn !== null) return ['done', null];
    if (today > dueOn) return ['expired', null];
    if (shown === null || expectedKg === null) return ['nodata', null];
    if (below) return ['behind', null];
    if (proven(lately) >= targetKg) return ['ready', null];
    if (shown >= targetKg) return ['unproven', 'confirm'];
    if (shown >= expectedKg * (1 - SLACK)) return ['ontrack', null];
    return ['unproven', reached(today) ? 'near' : 'easy'];
  };
  const [state, doubt] = judge();
  const nowKg = state === 'behind' ? best(lately) : shown;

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
