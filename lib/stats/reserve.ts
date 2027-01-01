/** Cuántas repeticiones quedaron en reserva en cada serie. Puro: también corre en el teléfono. */
import type { PlannedSet } from '../programs/types';

type Row = Record<string, unknown>;

/** Lo que pedía una serie; `repsMax`, si era un rango. */
type Wanted = Pick<PlannedSet, 'reps' | 'repsMax' | 'weightKg' | 'rir'>;

export interface Reserve {
  /** null si no se sabe. */
  rir: number | null;
  /** No la anotó: es la que pedía su programa. */
  assumed?: boolean;
}

/**
 * Lo que dejó en reserva: lo que anotó o, si no, lo que pedía su programa. Eso último solo si hizo
 * las repeticiones pedidas y con ese peso o menos: suponer de más inflaría su máximo.
 */
export function reserveOf(
  set: { weightKg: number; reps: number; rir: number | null; failed: boolean },
  wanted: Wanted | undefined,
): Reserve {
  if (set.rir !== null) return { rir: set.rir };
  if (set.failed) return { rir: 0 };
  if (!wanted || wanted.rir == null || set.reps < wanted.reps) return { rir: null };
  if (wanted.weightKg != null && set.weightKg > wanted.weightKg + 1e-9) return { rir: null };
  // Las que hizo de más salieron de la reserva.
  const extra = Math.max(0, set.reps - Math.max(wanted.reps, wanted.repsMax ?? 0));
  return { rir: Math.max(0, wanted.rir - extra), assumed: true };
}

/** Con programa, serie por serie; de una rutina, el mismo rango para todas. */
function wantedBy(plan: Row): (nth: number) => Wanted | undefined {
  const planned = (plan.planned_sets ?? []) as PlannedSet[];
  const { target_rep_min: min, target_rep_max: max, target_rir: rir } = plan;
  const same =
    min == null || rir == null
      ? undefined
      : { reps: Number(min), repsMax: max == null ? null : Number(max), weightKg: null, rir: Number(rir) };
  return (nth) => (planned.length ? planned[nth] : same);
}

/**
 * Las series de trabajo en orden, sin los descensos, cada una con su reserva. `plans`: las filas de
 * `session_exercises`. La enésima serie se compara con la enésima prevista; izquierda y derecha son la misma.
 */
export function withReserve<S extends object>(
  sets: readonly S[],
  plans: readonly object[],
): { row: S; nth: number; reserve: Reserve }[] {
  const keyOf = (row: object) => `${(row as Row).session_id}:${(row as Row).exercise_id}`;
  const wanted = new Map((plans as Row[]).map((plan) => [keyOf(plan), wantedBy(plan)]));
  const seen = new Map<string, number>();
  return sets
    .filter((row) => (row as Row).set_type !== 'drop')
    .sort((a, b) => Number((a as Row).set_index) - Number((b as Row).set_index))
    .map((row) => {
      const key = keyOf(row);
      const side = `${key}:${(row as Row).side ?? 'both'}`;
      const nth = seen.get(side) ?? 0;
      seen.set(side, nth + 1);
      const { weight_kg, reps, rir, set_type } = row as Row;
      const set = { weightKg: Number(weight_kg), reps: Number(reps), rir: rir == null ? null : Number(rir), failed: set_type === 'failure' };
      return { row, nth, reserve: reserveOf(set, wanted.get(key)?.(nth)) };
    });
}
