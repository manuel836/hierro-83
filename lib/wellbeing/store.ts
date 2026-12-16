/**
 * Acceso a datos de agua y sueño — Hierro 83 (T12).
 *
 * El cliente Supabase es inyectable (patrón T0/T1/T5/T6/T7):
 * las rutas pasan getSupabaseClient(); los tests pasan un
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
 *   no es cero horas: simplemente no hay fila.
 */
import type { SupabaseClient } from '@supabase/supabase-js';
import type { SleepLogInput, WaterLogInput } from '../validation/wellbeing';

/** Mínimo que el store necesita del cliente Supabase. */
export type WellbeingStoreClient = Pick<SupabaseClient, 'from' | 'auth'>;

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
const SLEEP_COLUMNS = 'id,user_id,log_date,sleep_hours,readiness_score';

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
  sleep_hours: number;
  readiness_score?: number | null;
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
  const { data: existing } = await client
    .from('sleep_logs')
    .select(SLEEP_COLUMNS)
    .eq('user_id', userId)
    .eq('log_date', input.logDate)
    .single();
  if (existing) {
    const row = existing as SleepRow;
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

/** Registros de sueño de un rango, ordenados por fecha. */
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
  return ((data ?? []) as SleepRow[]).map(toSleepDay);
}

function toSleepDay(row: SleepRow): SleepDay {
  return {
    logDate: row.log_date,
    sleepHours: Number(row.sleep_hours),
    readinessScore:
      row.readiness_score == null ? null : Number(row.readiness_score),
  };
}
