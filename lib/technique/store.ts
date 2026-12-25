/** Medidas guardadas de los análisis por video. RLS: cada quien las suyas. */
import type { DbClient } from '../db/client';
import { NutritionError } from '../nutrition/errors';
import type { LoggedSet } from './log';

interface SetRow {
  client_id: string;
  set_client_id: string | null;
  lift: LoggedSet['lift'];
  kg: number | string | null;
  done_on: string;
  reps: LoggedSet['reps'];
  thigh: number | string | null;
}

const numberOrNull = (value: number | string | null) => (value === null ? null : Number(value));

/** Las 200 más nuevas, de nueva a vieja. */
export async function listTechnique(db: DbClient, userId: string): Promise<LoggedSet[]> {
  const { data, error } = await db
    .from('technique_sets')
    .select('client_id,set_client_id,lift,kg,done_on,reps,thigh')
    .eq('user_id', userId)
    .order('done_on', { ascending: false })
    .order('created_at', { ascending: false })
    .limit(200);
  if (error) throw new Error('technique_list_failed');
  return ((data ?? []) as SetRow[]).map((row) => ({
    clientId: row.client_id,
    setClientId: row.set_client_id,
    lift: row.lift,
    kg: numberOrNull(row.kg),
    day: row.done_on,
    reps: row.reps,
    thigh: numberOrNull(row.thigh),
  }));
}

/** El mismo `clientId` reemplaza lo anterior. */
export async function saveTechnique(db: DbClient, userId: string, set: LoggedSet): Promise<void> {
  const { error } = await db.from('technique_sets').upsert(
    {
      user_id: userId,
      client_id: set.clientId,
      set_client_id: set.setClientId,
      lift: set.lift,
      kg: set.kg,
      done_on: set.day,
      reps: set.reps,
      thigh: set.thigh,
      updated_at: new Date().toISOString(),
    },
    { onConflict: 'user_id,client_id' },
  );
  if (error) throw new Error('technique_save_failed');
}

export async function deleteTechnique(
  db: DbClient,
  userId: string,
  clientId: string,
): Promise<void> {
  const { data, error } = await db
    .from('technique_sets')
    .delete()
    .eq('client_id', clientId)
    .eq('user_id', userId)
    .select('id');
  if (error) throw new Error('technique_delete_failed');
  if (!(data as unknown[] | null)?.length) throw new NutritionError(404, 'not_found');
}
