/**
 * Acceso a datos de ejercicios — Hierro 83 (T1).
 *
 * El cliente Supabase es inyectable (patrón T0, lib/auth/magic-link):
 * las rutas pasan getSupabaseClient(); los tests pasan un cliente
 * falso. La visibilidad la impone RLS en la base de datos
 * (user_id null o propio); el filtro en memoria solo ordena y
 * recorta por búsqueda, nunca amplía lo que RLS permite.
 */
import type { SupabaseClient } from '@supabase/supabase-js';
import type { ExerciseRow } from './search';
import type { ExerciseCreateInput } from '../validation/exercise';

/** Mínimo que el store necesita del cliente Supabase. */
export type ExerciseStoreClient = Pick<SupabaseClient, 'from' | 'auth'>;

const COLUMNS = 'id,user_id,name,muscle_groups,equipment,unilateral';

/** Biblioteca visible para un usuario: semilla + sus propios. */
export async function listExercises(
  client: ExerciseStoreClient,
  userId: string,
): Promise<ExerciseRow[]> {
  const { data, error } = await client
    .from('exercises')
    .select(COLUMNS)
    .or(`user_id.is.null,user_id.eq.${userId}`)
    .order('name');
  if (error) throw new Error('exercise_list_failed');
  return (data ?? []) as ExerciseRow[];
}

/** Crea un ejercicio propio: user_id siempre es el de la sesión. */
export async function createExercise(
  client: ExerciseStoreClient,
  userId: string,
  input: ExerciseCreateInput,
): Promise<ExerciseRow> {
  const { data, error } = await client
    .from('exercises')
    .insert({ user_id: userId, ...input })
    .select(COLUMNS)
    .single();
  if (error || !data) throw new Error('exercise_create_failed');
  return data as ExerciseRow;
}
