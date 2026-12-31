/** Lo que ya dicen sus datos de la semana, y cómo se cuenta. Puro. */
import { cardioLine } from '../cardio/cardio';
import { count, num } from '../format';
import { loggedDays } from '../nutriplan/review';
import type { NutriWeekAnswers, NutriWeekData } from '../nutriplan/types';
import { changesOf } from '../planner/trends';
import type { ExerciseTrend } from '../planner/types';
import { LIFT_LABELS } from '../programs/catalog';
import type { MainLift } from '../programs/types';
import { addDays } from '../stats/calendar';
import { LIFT_SLUGS } from '../stats/powerlifting';
import type { LoggedSet } from '../technique/log';
import { CLEAR_CHANGE, howToday } from '../technique/today';
import type { Lift } from '../technique/types';
import { hoursText } from '../wellbeing/rest';
import type { FactLine, WeekFacts } from './types';

const LIFTS = Object.keys(LIFT_SLUGS) as Lift[];
const mean = (list: number[]) => list.reduce((sum, value) => sum + value, 0) / list.length;

/** Cómo va su fuerza según sus series; null si no alcanzan para saberlo. */
export function strengthOf(trends: ExerciseTrend[], week: number): NutriWeekAnswers['strength'] | null {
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
  const full = loggedDays(data);
  const points = data.weights.filter((w) => w.logDate >= addDays(data.today, -13));
  const recent = points.filter((w) => w.logDate >= addDays(data.today, -6));
  const before = points.filter((w) => w.logDate < addDays(data.today, -6));
  const kg = (list: typeof points) => mean(list.map((w) => w.weightKg));
  return {
    food: {
      days: data.intake.filter((d) => d.date >= addDays(data.today, -7) && d.date < data.today).length,
      full: full.length,
      kcal: full.length ? mean(full.map((d) => d.kcal)) : 0,
      proteinG: full.length ? mean(full.map((d) => d.proteinG)) : 0,
    },
    weight: {
      weighIns: points.length,
      changeKg:
        recent.length && before.length ? Math.round((kg(recent) - kg(before)) * 10) / 10 : null,
    },
  };
}

/** Días con agua anotada para promediar. */
const ENOUGH_DAYS = 4;

/** Un día sin anotar (o en cero) no cuenta. */
export function waterOf(days: { ml: number }[], goalMl: number | null): WeekFacts['water'] {
  const logged = days.filter(({ ml }) => ml > 0);
  if (logged.length < ENOUGH_DAYS) return null;
  return { days: logged.length, ml: mean(logged.map(({ ml }) => ml)), goalMl };
}

const list = new Intl.ListFormat('es');
/** La cifra nunca se separa de su unidad al final del renglón. */
const unit = (value: number, decimals: number, name: string) => `${num(value, decimals)}\u00a0${name}`;
const named = (lifts: Lift[]) => list.format(lifts.map((lift) => LIFT_LABELS[LIFT_SLUGS[lift]].toLowerCase()));

/** Los datos en palabras. `silent`: sin calorías ni gramos. */
export function factLines({ training, food, weight, videos, sleep, water, cardio }: WeekFacts, silent: boolean): FactLine[] {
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
  if (cardio) lines.push({ id: 'cardio', text: cardioLine(cardio) });
  if (food) {
    const { days, full } = food;
    const means = `${unit(food.kcal, 0, 'kcal')} y ${unit(food.proteinG, 0, 'g')} de proteína en promedio.`;
    const logged = count(days, 'día anotado', 'días anotados');
    lines.push({
      id: 'food',
      text:
        days === 0
          ? 'Sin días de comida anotados.'
          : silent
            ? `${logged}.`
            : full === 0
              ? `${logged}, muy por debajo de tu meta.`
              : full === days
                ? `${logged}: ${means}`
                : `${count(full, 'día completo', 'días completos')} y ${days - full} a medias: ${means}`,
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
              : `${total}: tu promedio ${changeKg < 0 ? 'bajó' : 'subió'} ${unit(Math.abs(changeKg), 1, 'kg')}.`,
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
  if (sleep) {
    lines.push({
      id: 'sleep',
      text: `Dormiste ${hoursText(sleep.hours)} en promedio (${count(sleep.nights, 'noche', 'noches')}).`,
    });
  }
  if (water) {
    lines.push({
      id: 'water',
      text: `Tomaste ${unit(water.ml / 1000, 1, 'L')} de agua al día en promedio (${count(water.days, 'día', 'días')}).`,
    });
  }
  return lines;
}
