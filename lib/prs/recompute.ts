/**
 * PRs: recálculo en servidor — Hierro 83 (T4, F03).
 *
 * Un PR es un hecho de la base de datos, no de la pantalla:
 * `personal_records` guarda un único mejor por (usuario,
 * ejercicio, rango de reps), con el índice único
 * `prs_one_per_user_exercise_range` como garantía en BD.
 *
 * Reglas duras:
 * - El calentamiento nunca crea ni mueve un PR.
 * - El mejor de un rango es el mayor peso; a igual peso, más
 *   reps; a igualdad total, gana el primero alcanzado.
 * - El recálculo es idempotente: llamarlo dos veces deja un
 *   solo PR por rango (sin upsert: select + insert/update con
 *   eq, que es lo que el cliente falso de tests soporta y lo
 *   que PostgREST real también soporta).
 * - El 1RM estimado se calcula al leer (Brzycki, reps 1–10);
 *   en rango 11+ es null, pero el PR en 11+ sí existe.
 */
import type { DbClient } from '../db/client';
import {
  estimateOneRepMax,
  repRangeOf,
  type RepRange,
} from './brzycki';

/** Mínimo que el store necesita del cliente de datos. */
export type PrsStoreClient = DbClient;

export interface PersonalRecord {
  id?: string;
  userId: string;
  exerciseId: string;
  repRange: RepRange;
  weightKg: number;
  reps: number;
  sessionId?: string | null;
  achievedAt?: string | null;
  /** 1RM estimado Brzycki; null en rango 11+ (sin estimación). */
  estimatedOneRepMax: number | null;
}

const PR_COLUMNS =
  'id,user_id,exercise_id,rep_range,weight_kg,reps,session_id,achieved_at';

/** De fila de BD (snake_case) a PR (camelCase, con 1RM estimado). */
function toPersonalRecord(row: Record<string, unknown>): PersonalRecord {
  const weightKg = Number(row.weight_kg);
  const reps = row.reps as number;
  return {
    id: row.id as string | undefined,
    userId: row.user_id as string,
    exerciseId: row.exercise_id as string,
    repRange: row.rep_range as RepRange,
    weightKg,
    reps,
    sessionId: (row.session_id as string | null) ?? null,
    achievedAt: (row.achieved_at as string | null) ?? null,
    estimatedOneRepMax: estimateOneRepMax(weightKg, reps),
  };
}

/** PRs del usuario, opcionalmente de un solo ejercicio. */
export async function getPrs(
  client: PrsStoreClient,
  userId: string,
  exerciseId?: string,
): Promise<PersonalRecord[]> {
  let query = client
    .from('personal_records')
    .select(PR_COLUMNS)
    .eq('user_id', userId);
  if (exerciseId) {
    query = query.eq('exercise_id', exerciseId);
  }
  const { data, error } = await query.order('achieved_at', {
    ascending: false,
  });
  if (error) throw new Error('server_error');
  return ((data ?? []) as Record<string, unknown>[]).map(toPersonalRecord);
}

interface SetCandidate {
  id: string;
  weightKg: number;
  reps: number;
  sessionId: string | null;
  achievedAt: string | null;
}

/**
 * Recalcula los PRs de un ejercicio desde sus series efectivas
 * (sin calentamiento) y los persiste en personal_records.
 * El resultado es siempre el que dan las series de hoy: si una se borra,
 * se corrige o se descarta su entreno, el récord baja o desaparece.
 * Devuelve los PRs del ejercicio tras el recálculo.
 */
export async function recomputePrs(
  client: PrsStoreClient,
  userId: string,
  exerciseId: string,
): Promise<PersonalRecord[]> {
  // Se traen todas las series (incluido calentamiento) para poder
  // sincronizar sets.is_pr: el calentamiento nunca es PR (false).
  // La candidatura a PR filtra is_warmup en el bucle de abajo.
  const { data, error } = await client
    .from('sets')
    .select('id,weight_kg,reps,is_warmup,is_pr,session_id,deleted_at,created_at')
    .eq('user_id', userId)
    .eq('exercise_id', exerciseId)
    .order('created_at', { ascending: false });
  if (error) throw new Error('server_error');
  const sets = (data ?? []) as Record<string, unknown>[];
  const { data: discarded, error: discardedError } = await client
    .from('workout_sessions')
    .select('id')
    .eq('user_id', userId)
    .eq('status', 'abandoned');
  if (discardedError) throw new Error('server_error');
  const discardedIds = new Set(
    ((discarded ?? []) as Record<string, unknown>[]).map((row) => row.id),
  );
  /** Ni calentamiento, ni sin peso, ni borrada, ni de un entreno descartado. */
  const counts = (row: Record<string, unknown>) =>
    row.is_warmup !== true &&
    Number(row.weight_kg) > 0 &&
    !row.deleted_at &&
    !discardedIds.has(row.session_id);

  // Mejor serie por rango: mayor peso, desempate a más reps,
  // y a igualdad total, la primera alcanzada (la más antigua).
  const bestByRange = new Map<RepRange, SetCandidate>();
  for (const row of sets) {
    if (!counts(row)) continue;
    const range = repRangeOf(row.reps as number);
    const candidate: SetCandidate = {
      id: row.id as string,
      weightKg: Number(row.weight_kg),
      reps: row.reps as number,
      sessionId: (row.session_id as string | null) ?? null,
      achievedAt: (row.created_at as string | null) ?? null,
    };
    const current = bestByRange.get(range);
    if (
      !current ||
      candidate.weightKg > current.weightKg ||
      (candidate.weightKg === current.weightKg &&
        candidate.reps > current.reps)
    ) {
      bestByRange.set(range, candidate);
    }
  }

  for (const saved of await getPrs(client, userId, exerciseId)) {
    if (bestByRange.has(saved.repRange)) continue;
    const { error: staleError } = await client
      .from('personal_records')
      .delete()
      .eq('user_id', userId)
      .eq('id', saved.id);
    if (staleError) throw new Error('server_error');
  }

  for (const [range, candidate] of bestByRange) {
    const { data: existingRows, error: selectError } = await client
      .from('personal_records')
      .select(PR_COLUMNS)
      .eq('user_id', userId)
      .eq('exercise_id', exerciseId)
      .eq('rep_range', range);
    if (selectError) throw new Error('server_error');
    const existing = ((existingRows ?? []) as Record<string, unknown>[]).map(
      toPersonalRecord,
    )[0];
    if (!existing) {
      const { error: insertError } = await client
        .from('personal_records')
        .insert({
          user_id: userId,
          exercise_id: exerciseId,
          rep_range: range,
          weight_kg: candidate.weightKg,
          reps: candidate.reps,
          session_id: candidate.sessionId,
          achieved_at: candidate.achievedAt ?? new Date().toISOString(),
        });
      if (insertError) throw new Error('server_error');
    } else if (
      candidate.weightKg !== existing.weightKg ||
      candidate.reps !== existing.reps ||
      candidate.sessionId !== existing.sessionId
    ) {
      const { error: updateError } = await client
        .from('personal_records')
        .update({
          weight_kg: candidate.weightKg,
          reps: candidate.reps,
          session_id: candidate.sessionId,
          achieved_at: candidate.achievedAt ?? new Date().toISOString(),
          updated_at: new Date().toISOString(),
        })
        .eq('id', existing.id);
      if (updateError) throw new Error('server_error');
    }
  }

  // T14 (fix c): sets.is_pr es la verdad de la fila que lee SetRow.
  // La serie ganadora de cada rango queda is_pr=true; todas las
  // demás (incluido cualquier calentamiento) quedan en false, así
  // que un PR superado pierde el badge sin intervención de la UI.
  const winningIds = new Set(
    [...bestByRange.values()].map((c) => c.id),
  );
  for (const row of sets) {
    const shouldBePr =
      counts(row) && winningIds.has(row.id as string);
    if (Boolean(row.is_pr) !== shouldBePr) {
      const { error: flagError } = await client
        .from('sets')
        .update({ is_pr: shouldBePr })
        .eq('id', row.id as string);
      if (flagError) throw new Error('server_error');
    }
  }

  return getPrs(client, userId, exerciseId);
}
