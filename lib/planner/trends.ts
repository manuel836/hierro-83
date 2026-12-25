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

export type TrendSession = ExerciseTrend['sessions'][number] & {
  week: number;
  /** Alguna serie con menos repeticiones que las previstas. */
  repsShort: boolean;
  /** Alguna serie con menos peso que el previsto. */
  lighter: boolean;
  /** Kilos que faltaron en la serie que más lejos quedó de su peso. */
  kgShort: number;
};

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

export type WeekTrend = Omit<ExerciseTrend, 'sessions'> & { sessions: TrendSession[] };

/**
 * Calentamientos y dropsets no cuentan; a 0 kg la serie cuenta, pero sin
 * 1RM. Las sesiones de descarga quedan fuera enteras.
 */
export function buildTrends(input: {
  exercises: { slug: string; name: string }[];
  sets: TrendSet[];
}): WeekTrend[] {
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
