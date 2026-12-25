/** Lo que ya dicen sus datos de la semana, y cómo se cuenta. Puro. */
import { count, num } from '../format';
import { loggedDays } from '../nutriplan/review';
import type { NutriWeekAnswers, NutriWeekData } from '../nutriplan/types';
import type { TrendSession, WeekTrend } from '../planner/trends';
import { LIFT_LABELS } from '../programs/catalog';
import type { MainLift } from '../programs/types';
import { addDays } from '../stats/calendar';
import { LIFT_SLUGS } from '../stats/powerlifting';
import type { LoggedSet } from '../technique/log';
import { CLEAR_CHANGE, howToday } from '../technique/today';
import type { Lift } from '../technique/types';
import type { FactLine, WeekFacts } from './types';

const LIFTS = Object.keys(LIFT_SLUGS) as Lift[];
const mean = (list: number[]) => list.reduce((sum, value) => sum + value, 0) / list.length;

/**
 * Cuánto cambió el máximo estimado de un ejercicio: lo mejor de esa semana contra lo mejor de
 * la última anterior en que lo entrenó. Con repeticiones muy distintas no se comparan.
 */
function changeOf({ sessions }: WeekTrend, week: number): number | null {
  const best = (list: TrendSession[]) =>
    list
      .filter((s) => s.estimatedMax !== null)
      .reduce<TrendSession | null>((a, b) => (a && a.estimatedMax! >= b.estimatedMax! ? a : b), null);
  const past = sessions.filter((s) => s.week < week);
  const now = best(sessions.filter((s) => s.week >= week));
  const before = best(past.filter((s) => s.week === past.at(-1)!.week));
  if (!now || !before || Math.abs(now.reps - before.reps) > 2) return null;
  return now.estimatedMax! / before.estimatedMax! - 1;
}

/** Ejercicios que subieron o bajaron de verdad esa semana. */
export function changesOf(trends: WeekTrend[], week: number) {
  const changes = trends.map((t) => changeOf(t, week)).filter((change) => change !== null);
  return {
    up: changes.filter((change) => change >= 0.01).length,
    down: changes.filter((change) => change <= -0.02).length,
    known: changes.length,
  };
}

/** Cómo va su fuerza según sus series; null si no alcanzan para saberlo. */
export function strengthOf(trends: WeekTrend[], week: number): NutriWeekAnswers['strength'] | null {
  const { up, down, known } = changesOf(trends, week);
  if (known < 2) return null;
  if (down >= 2 && down > up) return 'down';
  return up > down ? 'up' : 'same';
}

/**
 * Cómo subió la barra en los videos desde `from`. De cada levantamiento cuenta el último día
 * que se pudo comparar, y de ese día la mejor serie: en las demás ya pesa el cansancio.
 */
export function videosOf(
  log: LoggedSet[],
  from: string,
  maxes: Partial<Record<MainLift, number>>,
): WeekFacts['videos'] {
  const recent = log.filter((set) => set.day >= from);
  if (recent.length === 0) return null;
  const last = (lift: Lift): number => {
    const read = recent
      .filter((set) => set.lift === lift)
      .map((set) => ({ day: set.day, ...howToday(set, log, maxes[LIFT_SLUGS[lift]]) }))
      .filter(({ kind }) => kind === 'slower' || kind === 'usual' || kind === 'faster');
    const day = read.map((r) => r.day).sort().at(-1);
    return Math.max(...read.filter((r) => r.day === day).map((r) => r.diff!));
  };
  const diffs = LIFTS.map((lift) => ({ lift, diff: last(lift) })).filter(({ diff }) => Number.isFinite(diff));
  return {
    sets: recent.length,
    slower: diffs.filter(({ diff }) => diff <= -CLEAR_CHANGE).map(({ lift }) => lift),
    faster: diffs.filter(({ diff }) => diff >= CLEAR_CHANGE).map(({ lift }) => lift),
  };
}

export function foodOf(data: NutriWeekData): Pick<WeekFacts, 'food' | 'weight'> {
  const days = loggedDays(data);
  const points = data.weights.filter((w) => w.logDate >= addDays(data.today, -13));
  const recent = points.filter((w) => w.logDate >= addDays(data.today, -6));
  const before = points.filter((w) => w.logDate < addDays(data.today, -6));
  const kg = (list: typeof points) => mean(list.map((w) => w.weightKg));
  return {
    food: {
      days: days.length,
      kcal: days.length ? mean(days.map((d) => d.kcal)) : 0,
      proteinG: days.length ? mean(days.map((d) => d.proteinG)) : 0,
    },
    weight: {
      weighIns: points.length,
      changeKg:
        recent.length && before.length ? Math.round((kg(recent) - kg(before)) * 10) / 10 : null,
    },
  };
}

const list = new Intl.ListFormat('es');
const named = (lifts: Lift[]) => list.format(lifts.map((lift) => LIFT_LABELS[LIFT_SLUGS[lift]].toLowerCase()));

/** Los datos en palabras. `silent`: sin calorías ni gramos. */
export function factLines({ training, food, weight, videos }: WeekFacts, silent: boolean): FactLine[] {
  const lines: FactLine[] = [];
  if (training) {
    const moves = [
      ...(training.up ? [`subió en ${count(training.up, 'ejercicio', 'ejercicios')}`] : []),
      ...(training.down ? [`bajó en ${count(training.down, 'ejercicio', 'ejercicios')}`] : []),
    ];
    lines.push({
      id: 'training',
      text: `Hiciste ${training.done} de ${count(training.planned, 'entreno', 'entrenos')}.${
        moves.length ? ` Tu fuerza ${moves.join(' y ')}.` : ''
      }`,
    });
  }
  if (food) {
    lines.push({
      id: 'food',
      text:
        food.days === 0
          ? 'Sin días de comida anotados.'
          : `${count(food.days, 'día anotado', 'días anotados')}${
              silent ? '' : `: ${num(food.kcal, 0)} kcal y ${num(food.proteinG, 0)} g de proteína en promedio`
            }.`,
    });
  }
  if (weight) {
    const { weighIns, changeKg } = weight;
    const total = `${count(weighIns, 'pesaje', 'pesajes')} en 2 semanas`;
    lines.push({
      id: 'weight',
      text:
        weighIns === 0
          ? 'Sin pesajes en 2 semanas.'
          : changeKg === null
            ? `${total}.`
            : changeKg === 0
              ? `${total}: tu promedio casi no cambió.`
              : `${total}: tu promedio ${changeKg < 0 ? 'bajó' : 'subió'} ${num(Math.abs(changeKg), 1)} kg.`,
    });
  }
  if (videos) {
    const { sets, slower, faster } = videos;
    const said = [
      ...(slower.length ? [`más lento en ${named(slower)}`] : []),
      ...(faster.length ? [`más rápido en ${named(faster)}`] : []),
    ];
    lines.push({
      id: 'videos',
      text: said.length
        ? `En tus videos, la barra subió ${said.join(' y ')}.`
        : `${count(sets, 'serie en video', 'series en video')}: nada fuera de lo normal.`,
    });
  }
  return lines;
}
