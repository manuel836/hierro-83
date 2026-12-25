/** Cómo va una meta. Puro. De dónde sale cada número: docs/evidencia-metas.md. */
import { addDays, daysBetween } from '../stats/calendar';
import { liftTrend, type LiftSet } from '../stats/powerlifting';
import type { Goal, GoalView, LiftPoint } from './types';

/** Un máximo varía de un día a otro, y hay semanas ligeras: cuenta lo mejor de seis semanas. */
export const RECENT_DAYS = 42;
/** Cuánto abajo del camino sigue siendo «a tiempo». */
const SLACK = 0.02;
/** Con menos tiempo que esto no hay ritmo que medir. */
const PACE_DAYS = 21;
/** Más lejos que esto no se promete nada. */
const FAR_DAYS = 730;
const TRAINED_DAYS = 28;

/** Lo mejor de las seis semanas que terminan ese día. */
export function bestAt(points: readonly LiftPoint[], day: string): number | null {
  const from = addDays(day, -RECENT_DAYS);
  const recent = points.filter(({ date }) => date > from && date <= day).map(({ kg }) => kg);
  return recent.length ? Math.max(...recent) : null;
}

/** `sets`: las de ese levantamiento, desde seis semanas antes de ponerla. */
export function viewGoal(goal: Goal, sets: readonly LiftSet[], today: string): GoalView {
  const { targetKg, dueOn, setOn } = goal;
  const points = liftTrend(sets).filter(({ date }) => date <= today);
  const nowKg = bestAt(points, today);
  const before = bestAt(points, setOn);
  // Sin series antes de ponerla, el camino sale de la primera que haga.
  const start = before === null ? (points.find(({ date }) => date > setOn) ?? null) : { date: setOn, kg: before };

  const lifted = sets.filter((set) => set.date >= setOn && set.date <= today && set.reps >= 1 && set.weightKg >= targetKg - 1e-9);
  const doneOn = lifted.length ? lifted.map(({ date }) => date).sort()[0] : null;

  const whole = start ? daysBetween(start.date, dueOn) : 0;
  const gone = start ? daysBetween(start.date, today) : 0;
  // Si partió de más arriba que la meta, lo que toca es la meta.
  const expectedKg = !start
    ? null
    : whole <= 0
      ? targetKg
      : Math.min(targetKg, start.kg + (targetKg - start.kg) * Math.min(1, gone / whole));

  const rise = start && nowKg !== null ? nowKg - start.kg : 0;
  const wait = start && nowKg !== null && gone >= PACE_DAYS && rise > 0 ? Math.ceil(((targetKg - nowKg) / rise) * gone) : null;

  const state =
    doneOn !== null
      ? 'done'
      : today > dueOn
        ? 'expired'
        : nowKg === null || expectedKg === null
          ? 'nodata'
          : nowKg >= targetKg
            ? 'ready'
            : nowKg < expectedKg * (1 - SLACK)
              ? 'behind'
              : 'ontrack';

  const month = addDays(today, -TRAINED_DAYS);
  return {
    ...goal,
    state,
    nowKg,
    start,
    expectedKg,
    doneOn,
    arrivesOn: wait !== null && wait > 0 && wait <= FAR_DAYS ? addDays(today, wait) : null,
    days: new Set(sets.filter(({ date }) => date > month && date <= today).map(({ date }) => date)).size,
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
