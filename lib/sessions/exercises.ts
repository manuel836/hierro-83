/**
 * Ejercicios de una sesión (tabla session_exercises): lectura y copia
 * desde la plantilla. Los cambios y sus errores viven en store.ts.
 */
import type { DbClient } from '../db/client';
import { exerciseImageUrl } from '../exercises/images';
import type { PlannedSet } from '../programs/types';
import type { TemplateExerciseRow } from '../templates/types';

export interface SessionExerciseRow extends TemplateExerciseRow {
  session_id?: string;
  equipment?: string[];
  unilateral?: boolean;
  /** Series previstas por el programa, en orden; vacío si no hay. */
  planned_sets?: PlannedSet[];
}

type Row = Record<string, unknown>;

export const PLAN_COLUMNS =
  'exercise_id,position,superset,target_sets,target_rep_min,target_rep_max,target_rir,target_rest_s,notes';

function toPlan(row: Row): SessionExerciseRow {
  const num = (value: unknown) => (value as number | null) ?? null;
  return {
    exercise_id: row.exercise_id as string,
    position: Number(row.position ?? 0),
    superset: num(row.superset),
    target_sets: num(row.target_sets),
    target_rep_min: num(row.target_rep_min),
    target_rep_max: num(row.target_rep_max),
    target_rir: num(row.target_rir),
    target_rest_s: num(row.target_rest_s),
    notes: (row.notes as string) ?? '',
  };
}

async function listPlan(
  client: DbClient,
  table: 'session_exercises' | 'template_exercises',
  column: 'session_id' | 'template_id',
  id: string,
): Promise<SessionExerciseRow[]> {
  const { data, error } = await client
    .from(table)
    .select(PLAN_COLUMNS)
    .eq(column, id)
    .order('position');
  if (error) throw new Error('session_exercises_failed');
  return ((data ?? []) as Row[])
    .map(toPlan)
    .sort((a, b) => a.position - b.position);
}

export async function listSessionExerciseRows(
  client: DbClient,
  sessionId: string,
): Promise<SessionExerciseRow[]> {
  const rows = await listPlan(
    client,
    'session_exercises',
    'session_id',
    sessionId,
  );
  if (rows.length === 0) return rows;
  const { data, error } = await client
    .from('session_exercises')
    .select('exercise_id,planned_sets')
    .eq('session_id', sessionId);
  if (error) throw new Error('session_exercises_failed');
  const planned = new Map(
    ((data ?? []) as Row[]).map((row) => [row.exercise_id, row.planned_sets]),
  );
  return rows.map((row) => ({
    ...row,
    planned_sets: (planned.get(row.exercise_id) as PlannedSet[]) ?? [],
  }));
}

export function listTemplateExerciseRows(client: DbClient, templateId: string) {
  return listPlan(client, 'template_exercises', 'template_id', templateId);
}

/** Copia la plantilla en la sesión; un ejercicio repetido entra una vez. */
export async function copyTemplateExercises(
  client: DbClient,
  sessionId: string,
  templateId: string,
): Promise<void> {
  const plan = await listTemplateExerciseRows(client, templateId);
  const unique = [...new Map(plan.map((r) => [r.exercise_id, r])).values()];
  if (unique.length === 0) return;
  const { error } = await client
    .from('session_exercises')
    .insert(
      unique
        .sort((a, b) => a.position - b.position)
        .map((row) => ({ session_id: sessionId, ...row })),
    );
  if (error) throw new Error('session_exercises_failed');
}

/** Añade nombre, equipo, lado e ilustración a cada ejercicio. */
export async function describeExercises(
  client: DbClient,
  rows: SessionExerciseRow[],
): Promise<SessionExerciseRow[]> {
  if (rows.length === 0) return [];
  const ids = [...new Set(rows.map((r) => r.exercise_id))];
  const found = new Map<string, Row>();
  for (let i = 0; i < ids.length; i += 150) {
    const { data, error } = await client
      .from('exercises')
      .select('id,name,equipment,unilateral,image_start')
      .in('id', ids.slice(i, i + 150));
    if (error) throw new Error('session_exercises_failed');
    for (const row of (data ?? []) as Row[]) found.set(row.id as string, row);
  }
  return rows.map((row) => {
    const exercise = found.get(row.exercise_id);
    return {
      ...row,
      exercise_name: exercise?.name as string | undefined,
      equipment: (exercise?.equipment as string[] | undefined) ?? [],
      unilateral: Boolean(exercise?.unilateral),
      imageUrl: exerciseImageUrl(exercise?.image_start as string | undefined),
    };
  });
}
