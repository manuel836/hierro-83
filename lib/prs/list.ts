/** Los récords para enseñarlos: su máximo estimado cuenta las repeticiones que le quedaban. */
import type { DbClient } from '../db/client';
import { listReserves } from '../stats/lifts';
import { estimateWithReserve } from './brzycki';
import { getPrs, type PersonalRecord } from './recompute';

/** Entrenos por consulta: con más, cada una tendría que pedir página tras página. */
const SESSIONS = 50;

export async function listPrs(db: DbClient, userId: string, exerciseId?: string): Promise<PersonalRecord[]> {
  const prs = await getPrs(db, userId, exerciseId);
  const sessions = [...new Set(prs.flatMap(({ sessionId }) => sessionId ?? []))];
  const batches = Array.from({ length: Math.ceil(sessions.length / SESSIONS) }, (_, i) => sessions.slice(i * SESSIONS, (i + 1) * SESSIONS));
  const exercises = exerciseId ? [exerciseId] : undefined;
  const sets = (await Promise.all(batches.map((batch) => listReserves(db, userId, { exercises, sessions: batch })))).flat();
  const keyOf = (session: unknown, exercise: unknown, kg: unknown, reps: unknown) =>
    `${session}:${exercise}:${Number(kg)}:${Number(reps)}`;
  const best = new Map<string, number>();
  for (const { row, reserve } of sets) {
    const key = keyOf(row.session_id, row.exercise_id, row.weight_kg, row.reps);
    const kg = estimateWithReserve(Number(row.weight_kg), Number(row.reps), reserve.rir);
    if (kg !== null) best.set(key, Math.max(best.get(key) ?? 0, kg));
  }
  return prs.map((pr) => ({
    ...pr,
    estimatedOneRepMax: best.get(keyOf(pr.sessionId, pr.exerciseId, pr.weightKg, pr.reps)) ?? pr.estimatedOneRepMax,
  }));
}
