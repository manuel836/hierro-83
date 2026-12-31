/**
 * Acceso a datos de agua y sueño — Hierro 83 (T12).
 *
 * El cliente de datos es inyectable (patrón T0/T1/T5/T6/T7):
 * las rutas pasan getServerClient(); los tests pasan un
 * cliente falso. La visibilidad la impone RLS en la base de
 * datos (user_id = auth.uid()); el store nunca amplía lo que
 * RLS permite.
 *
 * Reglas duras:
 * - Agua: un total por usuario y día (índice único
 *   `water_one_per_user_day`); sumar agua ACUMULA el total
 *   del día, no crea otra fila.
 * - Sueño: un registro por usuario y día; un segundo registro
 *   el mismo día ACTUALIZA, no duplica. Un día sin registro
 *   no es cero horas: simplemente no hay fila. La tabla no
 *   tiene llave única: si hay varias, vale la más nueva.
 */
import type { DbClient } from '../db/client';
import { addDays, toLocalDate } from '../stats/calendar';
import type { SleepLogInput, WaterLogInput, WaterSetInput } from '../validation/wellbeing';
import { latestWeightKg } from '../weight/store';
import { USUAL_DAYS, waterGoal, type Rest } from './rest';

/** Mínimo que el store necesita del cliente de datos. */
export type WellbeingStoreClient = DbClient;

export interface WaterDay {
  logDate: string;
  ml: number;
}

export interface SleepDay {
  logDate: string;
  sleepHours: number;
  readinessScore: number | null;
}

const WATER_COLUMNS = 'id,user_id,log_date,ml';
const SLEEP_COLUMNS = 'id,user_id,log_date,sleep_hours,readiness_score,updated_at';

interface WaterRow {
  id?: string;
  user_id: string;
  log_date: string;
  ml: number;
}

interface SleepRow {
  id?: string;
  user_id: string;
  log_date: string;
  sleep_hours: number | null;
  readiness_score?: number | null;
  updated_at?: string;
}

/** Suma ml al total de agua del día (upsert por usuario y día). */
export async function addWaterMl(
  client: WellbeingStoreClient,
  userId: string,
  input: WaterLogInput,
): Promise<WaterDay> {
  if (!Number.isFinite(input.ml) || input.ml <= 0) {
    throw new Error('invalid_water_ml');
  }
  const { data: existing } = await client
    .from('water_logs')
    .select(WATER_COLUMNS)
    .eq('user_id', userId)
    .eq('log_date', input.logDate)
    .single();
  if (existing) {
    const row = existing as WaterRow;
    const { data, error } = await client
      .from('water_logs')
      .update({ ml: Number(row.ml) + input.ml, updated_at: new Date().toISOString() })
      .eq('id', row.id)
      .eq('user_id', userId)
      .select(WATER_COLUMNS)
      .single();
    if (error || !data) throw new Error('water_log_failed');
    return toWaterDay(data as WaterRow);
  }
  const { data, error } = await client
    .from('water_logs')
    .insert({ user_id: userId, log_date: input.logDate, ml: input.ml })
    .select(WATER_COLUMNS)
    .single();
  if (error || !data) throw new Error('water_log_failed');
  return toWaterDay(data as WaterRow);
}

/** Deja el total del día (no suma): reintentar no cuenta dos veces. */
export async function setWaterMl(
  client: WellbeingStoreClient,
  userId: string,
  input: WaterSetInput,
): Promise<WaterDay> {
  if (!Number.isInteger(input.ml) || input.ml < 0 || input.ml > 10000) {
    throw new Error('invalid_water_ml');
  }
  const overwrite = async (): Promise<WaterDay | null> => {
    const { data, error } = await client
      .from('water_logs')
      .update({ ml: input.ml, updated_at: new Date().toISOString() })
      .eq('user_id', userId)
      .eq('log_date', input.logDate)
      .select(WATER_COLUMNS);
    if (error) throw new Error('water_log_failed');
    const row = (data as WaterRow[] | null)?.[0];
    return row ? toWaterDay(row) : null;
  };
  const updated = await overwrite();
  if (updated) return updated;
  const { data, error } = await client
    .from('water_logs')
    .insert({ user_id: userId, log_date: input.logDate, ml: input.ml })
    .select(WATER_COLUMNS)
    .single();
  if (data && !error) return toWaterDay(data as WaterRow);
  // Otra petición creó el día entre la lectura y el alta.
  const second = error?.code === '23505' ? await overwrite() : null;
  if (!second) throw new Error('water_log_failed');
  return second;
}

/** Los días con agua anotada de un rango. */
export async function getWaterDays(
  client: WellbeingStoreClient,
  userId: string,
  from: string,
  to: string,
): Promise<WaterDay[]> {
  const { data, error } = await client
    .from('water_logs')
    .select(WATER_COLUMNS)
    .eq('user_id', userId)
    .gte('log_date', from)
    .lte('log_date', to)
    .order('log_date', { ascending: true });
  if (error) throw new Error('water_list_failed');
  return ((data ?? []) as WaterRow[]).map(toWaterDay);
}

/** Total de agua de un día; 0 si no hay registro (no es un error). */
export async function getWaterMl(
  client: WellbeingStoreClient,
  userId: string,
  logDate: string,
): Promise<number> {
  const { data } = await client
    .from('water_logs')
    .select(WATER_COLUMNS)
    .eq('user_id', userId)
    .eq('log_date', logDate)
    .single();
  if (!data) return 0;
  return Number((data as WaterRow).ml);
}

function toWaterDay(row: WaterRow): WaterDay {
  return { logDate: row.log_date, ml: Number(row.ml) };
}

/** Registra el sueño de un día; un segundo registro actualiza. */
export async function logSleep(
  client: WellbeingStoreClient,
  userId: string,
  input: SleepLogInput,
): Promise<SleepDay> {
  if (
    !Number.isFinite(input.sleepHours) ||
    input.sleepHours < 0 ||
    input.sleepHours > 24
  ) {
    throw new Error('invalid_sleep_hours');
  }
  if (
    input.readinessScore != null &&
    (!Number.isInteger(input.readinessScore) ||
      input.readinessScore < 0 ||
      input.readinessScore > 100)
  ) {
    throw new Error('invalid_readiness_score');
  }
  // Sin .single(): con dos filas del día fallaba y se agregaba otra.
  const { data: found, error: failed } = await client
    .from('sleep_logs')
    .select(SLEEP_COLUMNS)
    .eq('user_id', userId)
    .eq('log_date', input.logDate)
    .order('updated_at', { ascending: false })
    .limit(1);
  if (failed) throw new Error('sleep_log_failed');
  const row = (found as SleepRow[] | null)?.[0];
  if (row) {
    const { data, error } = await client
      .from('sleep_logs')
      .update({
        sleep_hours: input.sleepHours,
        readiness_score: input.readinessScore ?? row.readiness_score ?? null,
        updated_at: new Date().toISOString(),
      })
      .eq('id', row.id)
      .eq('user_id', userId)
      .select(SLEEP_COLUMNS)
      .single();
    if (error || !data) throw new Error('sleep_log_failed');
    return toSleepDay(data as SleepRow);
  }
  const { data, error } = await client
    .from('sleep_logs')
    .insert({
      user_id: userId,
      log_date: input.logDate,
      sleep_hours: input.sleepHours,
      readiness_score: input.readinessScore ?? null,
      source: 'manual',
    })
    .select(SLEEP_COLUMNS)
    .single();
  if (error || !data) throw new Error('sleep_log_failed');
  return toSleepDay(data as SleepRow);
}

/** Borra la noche de un día, con sus filas repetidas. */
export async function deleteSleep(
  client: WellbeingStoreClient,
  userId: string,
  logDate: string,
): Promise<void> {
  const { error } = await client
    .from('sleep_logs')
    .delete()
    .eq('user_id', userId)
    .eq('log_date', logDate);
  if (error) throw new Error('sleep_delete_failed');
}

/** Registros de sueño de un rango, una noche por día, ordenados por fecha. */
export async function getSleepLogs(
  client: WellbeingStoreClient,
  userId: string,
  from: string,
  to: string,
): Promise<SleepDay[]> {
  const { data, error } = await client
    .from('sleep_logs')
    .select(SLEEP_COLUMNS)
    .eq('user_id', userId)
    .gte('log_date', from)
    .lte('log_date', to)
    .order('log_date', { ascending: true });
  if (error) throw new Error('sleep_list_failed');
  const newest = new Map<string, SleepRow>();
  const stamp = (row: SleepRow) => Date.parse(row.updated_at ?? '') || 0;
  for (const row of (data ?? []) as SleepRow[]) {
    if (row.sleep_hours == null) continue;
    const kept = newest.get(row.log_date);
    if (!kept || stamp(row) >= stamp(kept)) newest.set(row.log_date, row);
  }
  return [...newest.values()].map(toSleepDay);
}

/** Las últimas noches y el agua de hoy: lo que usan Hoy y el entreno. */
export async function getRest(
  client: WellbeingStoreClient,
  userId: string,
  now: Date = new Date(),
): Promise<Rest> {
  const date = toLocalDate(now);
  const [nights, water, weightKg] = await Promise.all([
    getSleepLogs(client, userId, addDays(date, -USUAL_DAYS), addDays(date, 1)),
    getWaterDays(client, userId, addDays(date, -7), addDays(date, 1)),
    latestWeightKg(client, userId),
  ]);
  return {
    nights: nights.map(({ logDate, sleepHours }) => ({ logDate, sleepHours })),
    water: { days: water, goalMl: waterGoal(weightKg) },
  };
}

function toSleepDay(row: SleepRow): SleepDay {
  return {
    logDate: row.log_date,
    sleepHours: Number(row.sleep_hours),
    readinessScore:
      row.readiness_score == null ? null : Number(row.readiness_score),
  };
}
