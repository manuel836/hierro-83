/** Tendencia por ejercicio a partir de las series registradas. Puro, sin red. */
import { estimateOneRepMax } from '../prs/brzycki';
import type { ExerciseTrend } from './types';

export interface TrendSet {
  slug: string;
  sessionId: string;
  date: string;
  weightKg: number;
  reps: number;
  rir: number | null;
  isWarmup: boolean;
  setType: string;
  plannedRir: number | null;
  /** Series previstas del ejercicio en esa sesión. */
  plannedSets: number;
  /** Lo previsto para esta serie; null si no había. */
  plannedWeightKg: number | null;
  plannedReps: number | null;
  deload: boolean;
  /** Semana del programa. */
  week: number;
}

export type TrendSession = ExerciseTrend['sessions'][number];

function summarize(sets: TrendSet[]): TrendSession {
  let estimatedMax: number | null = null;
  let reps = 0;
  for (const set of sets) {
    const value = estimateOneRepMax(set.weightKg, set.reps);
    if (value !== null && (estimatedMax === null || value > estimatedMax)) {
      estimatedMax = value;
      reps = set.reps;
    }
  }
  const gaps = sets.flatMap((s) =>
    s.rir === null || s.plannedRir === null ? [] : [s.rir - s.plannedRir],
  );
  return {
    estimatedMax,
    reps: estimatedMax === null ? Math.max(...sets.map((s) => s.reps)) : reps,
    rirGap: gaps.length ? gaps.reduce((a, b) => a + b, 0) / gaps.length : null,
    completedSets: sets.length,
    plannedSets: Math.max(...sets.map((s) => s.plannedSets)),
    week: sets[0].week,
    repsShort: sets.some((s) => s.plannedReps !== null && s.reps < s.plannedReps),
    lighter: sets.some(
      (s) => s.plannedWeightKg !== null && s.weightKg < s.plannedWeightKg - 1e-9,
    ),
    kgShort: Math.max(0, ...sets.map((s) => (s.plannedWeightKg ?? 0) - s.weightKg)),
  };
}

/** Dos sesiones se comparan si ambas tienen 1RM y repeticiones parecidas. */
export const comparable = (a: TrendSession, b: TrendSession): boolean =>
  a.estimatedMax !== null && b.estimatedMax !== null && Math.abs(a.reps - b.reps) <= 2;

/**
 * Cuánto cambió el máximo estimado: lo mejor de esa semana contra lo mejor de la última
 * anterior en que lo entrenó; null si no se puede comparar. Quien hace un ejercicio dos veces
 * por semana suele llevar un día ligero: la diferencia entre esos dos días no dice nada.
 */
export function weekChange({ sessions }: ExerciseTrend, week: number): number | null {
  const best = (list: TrendSession[]) =>
    list
      .filter((s) => s.estimatedMax !== null)
      .reduce<TrendSession | null>((a, b) => (a && a.estimatedMax! >= b.estimatedMax! ? a : b), null);
  const past = sessions.filter((s) => s.week < week);
  const now = best(sessions.filter((s) => s.week >= week));
  const before = best(past.filter((s) => s.week === past.at(-1)!.week));
  if (!now || !before || !comparable(now, before)) return null;
  return now.estimatedMax! / before.estimatedMax! - 1;
}

/** Cuántos ejercicios subieron o bajaron de verdad esa semana, de los que se pudo comparar. */
export function changesOf(
  trends: ExerciseTrend[],
  week: number,
): { up: number; down: number; known: number } {
  const changes = trends.map((t) => weekChange(t, week)).filter((change) => change !== null);
  return {
    up: changes.filter((change) => change > 0.01).length,
    down: changes.filter((change) => change <= -0.02 + 1e-9).length,
    known: changes.length,
  };
}

/**
 * Calentamientos y dropsets no cuentan; a 0 kg la serie cuenta, pero sin
 * 1RM. Las sesiones de descarga quedan fuera enteras.
 */
export function buildTrends(input: {
  exercises: { slug: string; name: string }[];
  sets: TrendSet[];
}): ExerciseTrend[] {
  const work = input.sets.filter(
    (s) => !s.isWarmup && s.setType !== 'drop' && s.reps > 0,
  );
  return input.exercises.flatMap(({ slug, name }) => {
    const bySession = new Map<string, TrendSet[]>();
    for (const set of work) {
      if (set.slug !== slug) continue;
      const found = bySession.get(set.sessionId);
      if (found) found.push(set);
      else bySession.set(set.sessionId, [set]);
    }
    if (bySession.size === 0) return [];
    const sessions = [...bySession.values()]
      .filter((sets) => !sets.some((s) => s.deload))
      .sort((a, b) => a[0].date.localeCompare(b[0].date))
      .map(summarize);
    return sessions.length ? [{ slug, name, sessions }] : [];
  });
}
