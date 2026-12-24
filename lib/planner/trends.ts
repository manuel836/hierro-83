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
}

function summarize(sets: TrendSet[]): ExerciseTrend['sessions'][number] {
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
  };
}

/** Calentamientos y dropsets no cuentan; a 0 kg la serie cuenta, pero sin 1RM. */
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
      .sort((a, b) => a[0].date.localeCompare(b[0].date))
      .map(summarize);
    return [{ slug, name, sessions }];
  });
}
