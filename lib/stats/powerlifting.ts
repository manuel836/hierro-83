/**
 * Puntos de powerlifting (puro). Todo sale de 1RM ESTIMADOS
 * (Brzycki, reps 1–10): nunca es una marca de competencia.
 */
import { estimateOneRepMax } from '../prs/brzycki';

export const LIFT_SLUGS = {
  squat: 'squat',
  bench: 'bench-press',
  deadlift: 'deadlift',
} as const;

export type Lift = keyof typeof LIFT_SLUGS;
export type Sex = 'male' | 'female';

export interface LiftPoint {
  date: string;
  kg: number;
}

export interface Total {
  kg: number;
  squatKg: number;
  benchKg: number;
  deadliftKg: number;
}

const round1 = (n: number) => Math.round(n * 10) / 10;

/** Mejor 1RM estimado por día, en orden cronológico. */
export function liftTrend(
  sets: ReadonlyArray<{ date: string; weightKg: number; reps: number }>,
): LiftPoint[] {
  const byDate = new Map<string, number>();
  for (const s of sets) {
    const kg = estimateOneRepMax(s.weightKg, s.reps);
    if (kg === null) continue;
    byDate.set(s.date, Math.max(byDate.get(s.date) ?? 0, kg));
  }
  return [...byDate]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, kg]) => ({ date, kg: round1(kg) }));
}

/** Suma de los mejores estimados; null si falta algún levantamiento. */
export function totalOf(lifts: Record<Lift, LiftPoint[]>): Total | null {
  if (!lifts.squat.length || !lifts.bench.length || !lifts.deadlift.length) {
    return null;
  }
  const best = (points: LiftPoint[]) => Math.max(...points.map((p) => p.kg));
  const squatKg = best(lifts.squat);
  const benchKg = best(lifts.bench);
  const deadliftKg = best(lifts.deadlift);
  return {
    kg: round1(squatKg + benchKg + deadliftKg),
    squatKg,
    benchKg,
    deadliftKg,
  };
}

const DOTS: Record<Sex, { c: number[]; max: number }> = {
  male: {
    c: [-307.75076, 24.0900756, -0.1918759221, 0.0007391293, -0.000001093],
    max: 210,
  },
  female: {
    c: [-57.96288, 13.6175032, -0.1126655495, 0.0005158568, -0.0000010706],
    max: 150,
  },
};

export function dots(totalKg: number, bodyweightKg: number, sex: Sex): number {
  const { c, max } = DOTS[sex];
  const bw = Math.min(max, Math.max(40, bodyweightKg));
  const denominator = c.reduce((sum, k, i) => sum + k * bw ** i, 0);
  return (totalKg * 500) / denominator;
}
