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
 *   que Supabase real también soporta).
 * - El 1RM estimado se calcula al leer (Brzycki, reps 1–10);
 *   en rango 11+ es null, pero el PR en 11+ sí existe.
 */
import type { SupabaseClient } from '@supabase/supabase-js';
import {
  estimateOneRepMax,
  repRangeOf,
  type RepRange,
} from './brzycki';

/** Mínimo que el store necesita del cliente Supabase. */
export type PrsStoreClient = Pick<SupabaseClient, 'from' | 'auth'>;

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

/** ¿Es este candidato mejor que el PR guardado? */
function isBetter(candidate: SetCandidate, current: PersonalRecord): boolean {
  if (candidate.weightKg !== current.weightKg) {
    return candidate.weightKg > current.weightKg;
  }
  return candidate.reps > current.reps;
}

/**
 * Recalcula los PRs de un ejercicio desde sus series efectivas
 * (sin calentamiento) y los persiste en personal_records.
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
    .select('id,weight_kg,reps,is_warmup,is_pr,session_id,created_at')
    .eq('user_id', userId)
    .eq('exercise_id', exerciseId)
    .order('created_at', { ascending: false });
  if (error) throw new Error('server_error');
  const sets = (data ?? []) as Record<string, unknown>[];

  // Mejor serie por rango: mayor peso, desempate a más reps,
  // y a igualdad total, la primera alcanzada (la más antigua).
  const bestByRange = new Map<RepRange, SetCandidate>();
  for (const row of sets) {
    if (row.is_warmup) continue; // el calentamiento nunca es candidato a PR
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
    } else if (isBetter(candidate, existing)) {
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
      row.is_warmup !== true && winningIds.has(row.id as string);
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
