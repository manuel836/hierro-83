/**
 * Acceso a datos de plantillas — Hierro 83 (T2).
 *
 * El cliente de datos es inyectable (patrón T0/T1): las rutas
 * pasan getServerClient(); los tests pasan un cliente falso.
 * La visibilidad la impone RLS en la base de datos (user_id
 * propio); el filtro en memoria solo ordena y recorta por
 * carpeta/búsqueda, nunca amplía lo que RLS permite.
 * `folder` es texto libre (carpeta), no una tabla: así lo
 * define replica/schema.sql.
 */
import type { DbClient } from '../db/client';
import { exerciseImageUrl } from '../exercises/images';
import { normalize } from '../exercises/search';
import type { TemplateCreateInput } from '../validation/template';
import type {
  TemplateDetail,
  TemplateExerciseRow,
  TemplateRow,
} from './types';

/** Mínimo que el store necesita del cliente de datos. */
export type TemplateStoreClient = DbClient;

const TEMPLATE_COLUMNS = 'id,user_id,folder,name';
const TEMPLATE_EXERCISE_COLUMNS =
  'id,template_id,exercise_id,position,target_sets,target_rep_min,target_rep_max,target_rir,target_rest_s,superset,notes';
/** Ids por consulta .in(), para no pasarse del largo de la URL. */
const IN_BATCH = 150;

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

function batches<T>(items: T[]): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += IN_BATCH) {
    out.push(items.slice(i, i + IN_BATCH));
  }
  return out;
}

/** Ejercicios de las plantillas dadas, con nombre e ilustración. */
async function listTemplateExercises(
  client: TemplateStoreClient,
  templateIds: string[],
): Promise<TemplateExerciseRow[]> {
  const rows: TemplateExerciseRow[] = [];
  for (const batch of batches(templateIds)) {
    const { data, error } = await client
      .from('template_exercises')
      .select(TEMPLATE_EXERCISE_COLUMNS)
      .in('template_id', batch)
      .order('position');
    if (error) throw new Error('template_exercises_failed');
    rows.push(...((data ?? []) as TemplateExerciseRow[]));
  }
  const ids = [...new Set(rows.map((row) => row.exercise_id))];
  const found = new Map<string, { name: string; image_start?: string | null }>();
  for (const batch of batches(ids)) {
    const { data, error } = await client
      .from('exercises')
      .select('id,name,image_start')
      .in('id', batch);
    if (error || !data) continue;
    for (const e of data as Array<{
      id: string;
      name: string;
      image_start?: string | null;
    }>) {
      found.set(e.id, e);
    }
  }
  for (const row of rows) {
    const exercise = found.get(row.exercise_id);
    row.exercise_name = exercise?.name;
    row.imageUrl = exerciseImageUrl(exercise?.image_start);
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

/**
 * Todas las filas llevan las mismas claves: en un insert múltiple,
 * PostgREST manda null en la que falte, y notes es not null.
 */
async function insertTemplateExercises(
  client: TemplateStoreClient,
  templateId: string,
  exercises: TemplateCreateInput['exercises'],
): Promise<void> {
  if (exercises.length === 0) return;
  const rows = exercises.map((ex) => ({
    template_id: templateId,
    exercise_id: ex.exercise_id,
    position: ex.position,
    target_sets: ex.target_sets ?? null,
    target_rep_min: ex.target_rep_min ?? null,
    target_rep_max: ex.target_rep_max ?? null,
    target_rir: ex.target_rir ?? null,
    target_rest_s: ex.target_rest_s ?? null,
    superset: ex.superset ?? null,
    notes: ex.notes ?? '',
  }));
  const { error } = await client.from('template_exercises').insert(rows);
  if (error) throw new Error('template_exercises_insert_failed');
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
  try {
    await insertTemplateExercises(client, template.id!, input.exercises);
  } catch {
    // Sin esto, cada reintento dejaría otra rutina vacía.
    await client
      .from('workout_templates')
      .delete()
      .eq('id', template.id!)
      .eq('user_id', userId);
    throw new Error('template_create_failed');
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
      superset: ex.superset ?? null,
      notes: ex.notes ?? '',
    })),
  });
}

/**
 * Reemplaza nombre, carpeta y ejercicios de una plantilla propia.
 * No hay transacciones por PostgREST: primero se insertan las filas
 * nuevas y después se borran las viejas por id, para que un fallo a
 * la mitad nunca deje la rutina sin ejercicios. Las sesiones pasadas
 * no se tocan.
 */
export async function updateTemplate(
  client: TemplateStoreClient,
  userId: string,
  id: string,
  input: TemplateCreateInput,
): Promise<TemplateDetail> {
  const current = await getTemplateDetail(client, userId, id);
  const oldIds = current.exercises.map((ex) => ex.id!);
  await insertTemplateExercises(client, id, input.exercises);
  // Un solo delete por lote: cada uno es todo o nada.
  for (const batch of batches(oldIds)) {
    const { error } = await client
      .from('template_exercises')
      .delete()
      .in('id', batch);
    if (error) throw new Error('template_update_failed');
  }
  const { error } = await client
    .from('workout_templates')
    .update({ name: input.name, folder: input.folder ?? '' })
    .eq('id', id)
    .eq('user_id', userId);
  if (error) throw new Error('template_update_failed');
  return getTemplateDetail(client, userId, id);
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
