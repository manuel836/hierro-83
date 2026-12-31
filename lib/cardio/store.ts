/** El cardio anotado. RLS: cada quien el suyo; su coach solo lo lee. */
import type { DbClient } from '../db/client';
import { NutritionError } from '../nutrition/errors';
import { KINDS, type CardioLog } from './cardio';

interface CardioRow {
  id: string;
  log_date: string;
  type: string;
  duration_min: number;
  distance_km: number | string | null;
  effort: CardioLog['effort'] | null;
  updated_at: string;
}

const COLUMNS = 'id,log_date,type,duration_min,distance_km,effort,updated_at';

const query = (db: DbClient, userId: string) => db.from('cardio_logs').select(COLUMNS).eq('user_id', userId);

/** Los 1000 más nuevos, de nuevo a viejo. */
async function read(rows: ReturnType<typeof query>): Promise<CardioLog[]> {
  const { data, error } = await rows
    .order('log_date', { ascending: false })
    .order('created_at', { ascending: false })
    .limit(1000);
  if (error) throw new Error('cardio_list_failed');
  return ((data ?? []) as CardioRow[]).map((row) => ({
    id: row.id,
    day: row.log_date,
    kind: KINDS.find((kind) => kind === row.type) ?? 'otro',
    minutes: row.duration_min,
    effort: row.effort ?? 'medium',
    km: row.distance_km === null ? null : Number(row.distance_km),
    at: new Date(row.updated_at).toISOString(),
  }));
}

export async function listCardio(db: DbClient, userId: string): Promise<CardioLog[]> {
  return read(query(db, userId));
}

/** Desde el día `from`, incluido. */
export async function listCardioSince(db: DbClient, userId: string, from: string): Promise<CardioLog[]> {
  return read(query(db, userId).gte('log_date', from));
}

/** El mismo `id` reemplaza lo anterior, salvo que arriba haya algo más nuevo (p. ej. de otro teléfono). */
export async function saveCardio(db: DbClient, userId: string, log: CardioLog): Promise<void> {
  // Un reloj adelantado no debe ganarle a lo que se corrija después.
  const at = new Date(Math.min(Date.parse(log.at), Date.now())).toISOString();
  const row = {
    log_date: log.day,
    type: log.kind,
    duration_min: log.minutes,
    distance_km: log.km,
    effort: log.effort,
    updated_at: at,
  };
  const { data, error } = await db
    .from('cardio_logs')
    .update(row)
    .eq('id', log.id)
    .eq('user_id', userId)
    .lte('updated_at', at)
    .select('id');
  if (error) throw new Error('cardio_save_failed');
  if ((data as unknown[] | null)?.length) return;
  // O no existe, o ya hay algo más nuevo (o de otra cuenta): eso no se toca.
  const { error: failed } = await db
    .from('cardio_logs')
    .upsert({ id: log.id, user_id: userId, ...row }, { onConflict: 'id', ignoreDuplicates: true });
  if (failed) throw new Error('cardio_save_failed');
}

export async function deleteCardio(db: DbClient, userId: string, id: string): Promise<void> {
  const { data, error } = await db
    .from('cardio_logs')
    .delete()
    .eq('id', id)
    .eq('user_id', userId)
    .select('id');
  if (error) throw new Error('cardio_delete_failed');
  if (!(data as unknown[] | null)?.length) throw new NutritionError(404, 'not_found');
}
