/**
 * Cómo va una meta. Puro. De dónde sale cada número: docs/evidencia-metas.md.
 *
 * Una serie lejos del fallo dice lo menos que da la persona, no lo más: con ella se puede saber que
 * va bien, pero nunca que va mal. Por eso «atrasada» pide una serie casi al límite.
 */
import { addDays, daysBetween } from '../stats/calendar';
import { estimateOneRepMax } from '../prs/brzycki';
import { liftTrend, type LiftSet } from '../stats/powerlifting';
import type { Goal, GoalState, GoalView, LiftPoint } from './types';

/** Hasta dónde se mira atrás: el último ciclo completo, con su pico. */
export const CYCLE_DAYS = 120;
/** Tras un mes sin entrenarlo, lo de antes ya no dice lo que da. */
const PAUSE_DAYS = 28;
/** Lo que cuenta como estas semanas. */
const RECENT_DAYS = 42;
/** Cuánto abajo del camino sigue siendo «a tiempo». */
const SLACK = 0.02;
/** Lo que cambia un máximo de un día a otro: menos que eso no prueba nada (Grgic 2020). */
const SWING = 0.04;
/** Con menos tiempo que esto no hay ritmo que medir. */
const PACE_DAYS = 21;
/** Más lejos que esto no se promete nada. */
const FAR_DAYS = 730;
const TRAINED_DAYS = 28;

const highest = (kilos: (number | null)[]): number | null => {
  const known = kilos.filter((kg) => kg !== null);
  return known.length ? Math.max(...known) : null;
};

/** Las series que dicen lo que da ese día: del último ciclo y sin un mes de pausa en medio. */
function current(sets: readonly LiftSet[], day: string, from: string): LiftSet[] {
  const days = [...new Set(sets.map(({ date }) => date))].filter((date) => date <= day).sort().reverse();
  let since: string | null = null;
  for (const date of days) {
    if (daysBetween(date, since ?? day) > PAUSE_DAYS) break;
    since = date;
  }
  return since === null ? [] : sets.filter(({ date }) => date >= since && date > from && date <= day);
}

const best = (sets: readonly LiftSet[]) => highest(liftTrend(sets).map(({ kg }) => kg));

/** Su mejor máximo estimado, para proponerle una meta. */
export const bestToday = (sets: readonly LiftSet[], today: string): number | null =>
  best(current(sets, today, addDays(today, -CYCLE_DAYS)));

/** Lo más que daba en esa serie; null si quedó lejos del límite. */
function ceiling({ weightKg, reps, rir, spare }: LiftSet): number | null {
  return spare == null ? null : estimateOneRepMax(weightKg, Math.min(10, reps + (rir ?? 0) + spare));
}

/** `sets`: las de ese levantamiento, desde un ciclo antes de ponerla. */
export function viewGoal(goal: Goal, sets: readonly LiftSet[], today: string): GoalView {
  const { targetKg, dueOn, setOn } = goal;
  const past = sets.filter(({ date }) => date <= today);
  const points = liftTrend(past);
  const from = addDays(setOn, -CYCLE_DAYS);

  const before = best(current(past, setOn, from));
  // Sin series antes de ponerla, el camino sale de la primera que haga.
  const start: LiftPoint | null =
    before === null ? (points.find(({ date }) => date > setOn) ?? null) : { date: setOn, kg: before };
  const mine = current(past, today, from);
  const shown = best(mine);
  // Sin suponer la reserva: para decirle que lo intente, tiene que constar.
  const sure = best(mine.map((set) => (set.assumed ? { ...set, rir: null } : set)));
  const lately = past.filter(({ date }) => date > addDays(today, -RECENT_DAYS));
  const now = best(lately);

  const lifted = past.filter((set) => set.date >= setOn && set.reps >= 1 && set.weightKg >= targetKg - 1e-9);
  const doneOn = lifted.length ? lifted.map(({ date }) => date).sort()[0] : null;

  /** Lo que tocaba ese día. Si partió de más arriba que la meta, lo que toca es la meta. */
  const expectedOn = (day: string): number | null => {
    if (!start) return null;
    const whole = daysBetween(start.date, dueOn);
    const part = whole > 0 ? Math.min(1, Math.max(0, daysBetween(start.date, day) / whole)) : 1;
    return Math.min(targetKg, start.kg + (targetKg - start.kg) * part);
  };
  const expectedKg = expectedOn(today);
  const gone = start ? daysBetween(start.date, today) : 0;
  // Cada serie contra lo que tocaba su día: la de hace un mes no tenía que dar lo de hoy.
  const measured = lately.some((set) => ceiling(set) !== null);
  const reached = lately.some((set) => {
    const most = ceiling(set) ?? best([set]);
    return most !== null && most >= (expectedOn(set.date) ?? 0) * (1 - SWING);
  });

  const judge = (): [GoalState, GoalView['doubt']] => {
    if (doneOn !== null) return ['done', null];
    if (today > dueOn) return ['expired', null];
    if (shown === null || expectedKg === null) return ['nodata', null];
    if (measured && !reached) return ['behind', null];
    if (sure !== null && sure >= targetKg) return ['ready', null];
    if (shown >= targetKg) return ['unproven', 'assumed'];
    if (shown >= expectedKg * (1 - SLACK)) return ['ontrack', null];
    return ['unproven', measured ? 'near' : 'easy'];
  };
  const [state, doubt] = judge();
  const nowKg = state === 'behind' ? now : shown;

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
