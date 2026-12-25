/**
 * Resumen de un entreno. Puro y solo importa tipos: también corre en
 * el teléfono, para poder terminar sin señal.
 */
import type { SetRow } from './store';

export interface BestSet {
  weightKg: number;
  reps: number;
  rir?: number | null;
}

export interface PerExerciseSummary {
  exerciseId: string;
  exerciseName?: string;
  bestSet: BestSet;
  previousBestSet: BestSet | null;
  /** Diferencia de peso vs la última vez, en kg; null sin historial. */
  deltaKg: number | null;
}

export interface SessionSummary {
  sessionId?: string;
  /** Series efectivas (sin calentamiento). */
  totalSets: number;
  /** Volumen efectivo en kg: suma de peso × reps, sin calentamiento. */
  totalVolumeKg: number;
  /** Duración en minutos entre started_at y ended_at. */
  durationMin: number | null;
  perExercise: PerExerciseSummary[];
}

/** Mejor serie efectiva de un grupo: más peso, desempate a más reps. */
export function bestOf(sets: SetRow[]): BestSet | null {
  const effective = sets.filter((s) => !s.is_warmup);
  if (effective.length === 0) return null;
  const best = effective.reduce((a, b) =>
    b.weight_kg > a.weight_kg ||
    (b.weight_kg === a.weight_kg && b.reps > a.reps)
      ? b
      : a,
  );
  return { weightKg: best.weight_kg, reps: best.reps, rir: best.rir ?? null };
}

/**
 * Resumen de una sesión vs la anterior (puro, testeable).
 * `current` son las series de esta sesión; `previous`, las de
 * la última vez de cada ejercicio. El calentamiento
 * no cuenta en volumen, totales ni mejores.
 */
export function summarizeSession(
  current: Array<Pick<SetRow, 'exercise_id' | 'weight_kg' | 'reps' | 'is_warmup'>>,
  previous: Array<Pick<SetRow, 'exercise_id' | 'weight_kg' | 'reps' | 'is_warmup'>>,
  exerciseNames: Map<string, string> = new Map(),
): SessionSummary {
  const effective = current.filter((s) => !s.is_warmup);
  const totalVolumeKg = effective.reduce(
    (sum, s) => sum + s.weight_kg * s.reps,
    0,
  );
  const byExercise = new Map<string, SetRow[]>();
  for (const s of effective) {
    const list = byExercise.get(s.exercise_id) ?? [];
    list.push(s as SetRow);
    byExercise.set(s.exercise_id, list);
  }
  const prevByExercise = new Map<string, SetRow[]>();
  for (const s of previous.filter((p) => !p.is_warmup)) {
    const list = prevByExercise.get(s.exercise_id) ?? [];
    list.push(s as SetRow);
    prevByExercise.set(s.exercise_id, list);
  }
  const perExercise: PerExerciseSummary[] = [...byExercise.entries()].map(
    ([exerciseId, sets]) => {
      const bestSet = bestOf(sets)!;
      const prev = bestOf(prevByExercise.get(exerciseId) ?? []);
      return {
        exerciseId,
        exerciseName: exerciseNames.get(exerciseId),
        bestSet,
        previousBestSet: prev,
        deltaKg: prev ? bestSet.weightKg - prev.weightKg : null,
      };
    },
  );
  return {
    totalSets: effective.length,
    totalVolumeKg,
    durationMin: null,
    perExercise,
  };
}

/** Minutos entre el inicio y el fin; null si alguna fecha no se entiende. */
export function minutesBetween(startedAt: string, endedAt: string): number | null {
  const started = Date.parse(startedAt);
  const ended = Date.parse(endedAt);
  return Number.isFinite(started) && Number.isFinite(ended)
    ? Math.max(0, Math.round((ended - started) / 60000))
    : null;
}
