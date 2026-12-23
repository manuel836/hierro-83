/**
 * Acceso a datos de plantillas — Hierro 83 (T2).
 *
 * El cliente Supabase es inyectable (patrón T0/T1): las rutas
 * pasan getSupabaseClient(); los tests pasan un cliente falso.
 * La visibilidad la impone RLS en la base de datos (user_id
 * propio); el filtro en memoria solo ordena y recorta por
 * carpeta/búsqueda, nunca amplía lo que RLS permite.
 * `folder` es texto libre (carpeta), no una tabla: así lo
 * define replica/schema.sql.
 */
import type { SupabaseClient } from '@supabase/supabase-js';
import { normalize } from '../exercises/search';
import type { TemplateCreateInput } from '../validation/template';
import type {
  TemplateDetail,
  TemplateExerciseRow,
  TemplateRow,
} from './types';

/** Mínimo que el store necesita del cliente Supabase. */
export type TemplateStoreClient = Pick<SupabaseClient, 'from' | 'auth'>;

const TEMPLATE_COLUMNS = 'id,user_id,folder,name';
const TEMPLATE_EXERCISE_COLUMNS =
  'id,template_id,exercise_id,position,target_sets,target_rep_min,target_rep_max,target_rir,target_rest_s';

/** Plantillas propias con sus ejercicios, ordenadas por nombre. */
export async function listTemplates(
  client: TemplateStoreClient,
  userId: string,
): Promise<TemplateDetail[]> {
  const { data, error } = await client
    .from('workout_templates')
    .select(TEMPLATE_COLUMNS)
    .eq('user_id', userId)
    .order('name');
  if (error) throw new Error('template_list_failed');
  const templates = (data ?? []) as TemplateRow[];
  const exercises = await listTemplateExercises(
    client,
    templates.map((template) => template.id!),
  );
  return templates.map((template) => ({
    ...template,
    exercises: exercises.filter((ex) => ex.template_id === template.id),
  }));
}

/** Filtro puro por carpeta y texto (nombre), combinables. */
export function filterTemplates<T extends TemplateRow>(
  rows: T[],
  options: { folder?: string; q?: string } = {},
): T[] {
  let found = rows;
  if (options.folder) {
    found = found.filter((row) => row.folder === options.folder);
  }
  const query = options.q ? normalize(options.q) : '';
  if (query) {
    found = found.filter((row) => normalize(row.name).includes(query));
  }
  return found;
}

/** Ejercicios de las plantillas dadas, con el nombre resuelto. */
async function listTemplateExercises(
  client: TemplateStoreClient,
  templateIds: string[],
): Promise<TemplateExerciseRow[]> {
  if (templateIds.length === 0) return [];
  const { data, error } = await client
    .from('template_exercises')
    .select(TEMPLATE_EXERCISE_COLUMNS)
    .in('template_id', templateIds)
    .order('position');
  if (error) throw new Error('template_exercises_failed');
  const rows = (data ?? []) as TemplateExerciseRow[];
  const ids = [...new Set(rows.map((row) => row.exercise_id))];
  if (ids.length > 0) {
    const { data: exercises, error: exercisesError } = await client
      .from('exercises')
      .select('id,name')
      .in('id', ids);
    if (!exercisesError && exercises) {
      const names = new Map(
        (exercises as Array<{ id: string; name: string }>).map((e) => [
          e.id,
          e.name,
        ]),
      );
      for (const row of rows) {
        row.exercise_name = names.get(row.exercise_id);
      }
    }
  }
  return rows;
}

/** Una plantilla propia con sus ejercicios; si no es suya, no existe. */
export async function getTemplateDetail(
  client: TemplateStoreClient,
  userId: string,
  id: string,
): Promise<TemplateDetail> {
  const { data, error } = await client
    .from('workout_templates')
    .select(TEMPLATE_COLUMNS)
    .eq('id', id)
    .eq('user_id', userId)
    .single();
  if (error || !data) throw new Error('template_not_found');
  const template = data as TemplateRow;
  const exercises = await listTemplateExercises(client, [template.id!]);
  return { ...template, exercises };
}

/** Crea una plantilla propia: user_id siempre es el de la sesión. */
export async function createTemplate(
  client: TemplateStoreClient,
  userId: string,
  input: TemplateCreateInput,
): Promise<TemplateDetail> {
  const { data, error } = await client
    .from('workout_templates')
    .insert({
      user_id: userId,
      folder: input.folder ?? '',
      name: input.name,
    })
    .select(TEMPLATE_COLUMNS)
    .single();
  if (error || !data) throw new Error('template_create_failed');
  const template = data as TemplateRow;
  if (input.exercises.length > 0) {
    const rows = input.exercises.map((ex) => ({
      template_id: template.id,
      ...ex,
    }));
    const { error: exercisesError } = await client
      .from('template_exercises')
      .insert(rows)
      .select(TEMPLATE_EXERCISE_COLUMNS);
    if (exercisesError) throw new Error('template_create_failed');
  }
  return getTemplateDetail(client, userId, template.id!);
}

/**
 * Duplica una plantilla propia con sus ejercicios y objetivos.
 * La copia se llama "<nombre> (copia)" y es independiente:
 * editarla no toca la original.
 */
export async function duplicateTemplate(
  client: TemplateStoreClient,
  userId: string,
  id: string,
): Promise<TemplateDetail> {
  const original = await getTemplateDetail(client, userId, id);
  return createTemplate(client, userId, {
    name: `${original.name} (copia)`,
    folder: original.folder,
    exercises: original.exercises.map((ex) => ({
      exercise_id: ex.exercise_id,
      position: ex.position,
      target_sets: ex.target_sets ?? undefined,
      target_rep_min: ex.target_rep_min ?? undefined,
      target_rep_max: ex.target_rep_max ?? undefined,
      target_rir: ex.target_rir ?? undefined,
      target_rest_s: ex.target_rest_s ?? undefined,
    })),
  });
}

/**
 * Borra una plantilla propia y sus ejercicios (cascade en BD;
 * aquí se borran explícitos para que el falso de tests y la
 * base real se comporten igual). Solo la suya: si no es suya,
 * no existe.
 */
export async function deleteTemplate(
  client: TemplateStoreClient,
  userId: string,
  id: string,
): Promise<void> {
  await getTemplateDetail(client, userId, id);
  const { error: exercisesError } = await client
    .from('template_exercises')
    .delete()
    .eq('template_id', id);
  if (exercisesError) throw new Error('template_delete_failed');
  const { error } = await client
    .from('workout_templates')
    .delete()
    .eq('id', id)
    .eq('user_id', userId);
  if (error) throw new Error('template_delete_failed');
}
