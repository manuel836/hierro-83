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
 * - Meta de agua: si no se puede saber qué contestó, no se
 *   calcula otra: su médico pudo limitarle los líquidos.
 */
import type { DbClient } from '../db/client';
import { NutritionError } from '../nutrition/errors';
import { activeAnswers } from '../nutriplan/store';
import { addDays, toLocalDate } from '../stats/calendar';
import {
  savedWaterSchema,
  waterPlanSchema,
  type SleepLogInput,
  type WaterAnswersInput,
  type WaterLogInput,
  type WaterSetInput,
} from '../validation/wellbeing';
import { latestWeightKg } from '../weight/store';
import { USUAL_DAYS, type Rest } from './rest';
import { isStale, USUAL, waterGoalOf, type WaterAnswers, type WaterBasics, type WaterGoal } from './water';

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

/** La tabla aún no existe: la vista previa se publica antes que su migración. */
const noTable = (error: unknown) =>
  ['42P01', 'PGRST205'].includes((error as { code?: string }).code ?? '');

/** Lo que contestó; null si no ha contestado o lo guardado no sirve. */
export async function getWaterProfile(
  client: WellbeingStoreClient,
  userId: string,
): Promise<WaterAnswers | null> {
  const { data, error } = await client
    .from('water_profiles')
    .select('answers')
    .eq('user_id', userId)
    .limit(1);
  if (error) {
    if (noTable(error)) return null;
    throw new Error('water_profile_failed');
  }
  const raw = (data as { answers: unknown }[] | null)?.[0]?.answers;
  const saved = savedWaterSchema.safeParse(raw);
  if (saved.success) return saved.data;
  // Aunque lo demás no sirva, lo de su médico se respeta: sin una cantidad clara, sin meta.
  const doctor = (raw as { doctor?: unknown } | undefined)?.doctor;
  if (doctor === undefined || doctor === null) return null;
  const amount = savedWaterSchema.shape.doctor.safeParse(doctor);
  return { ...USUAL, basics: null, test: null, doctor: amount.data ?? 'ask', on: toLocalDate(new Date()) };
}

export async function setWaterProfile(
  client: WellbeingStoreClient,
  userId: string,
  input: WaterAnswersInput,
  now: Date = new Date(),
): Promise<WaterAnswers> {
  // Se copia lo del plan: si un día lo deja, su meta no se queda sin sexo, edad ni actividad.
  const basics = input.basics ?? (input.doctor === null ? (await planData(client, userId)).plan : null);
  const saved = { ...input, basics, on: toLocalDate(now) };
  const answers = savedWaterSchema.safeParse(saved).success ? saved : { ...saved, basics: input.basics };
  const { error } = await client
    .from('water_profiles')
    .upsert({ user_id: userId, answers, updated_at: now.toISOString() }, { onConflict: 'user_id' });
  if (error) {
    if (noTable(error)) throw new NutritionError(503, 'not_ready');
    throw new Error('water_profile_failed');
  }
  return answers;
}

export async function deleteWaterProfile(
  client: WellbeingStoreClient,
  userId: string,
): Promise<void> {
  const { error } = await client.from('water_profiles').delete().eq('user_id', userId);
  if (error && !noTable(error)) throw new Error('water_profile_failed');
}

interface PlanData {
  plan: WaterBasics | null;
  weightKg: number | null;
  /** Lleva un cuidado de salud; el plan no guarda cuál. */
  careful: boolean;
}
const NO_PLAN: PlanData = { plan: null, weightKg: null, careful: false };

/** Lo del plan de comida en curso. */
async function planData(client: DbClient, userId: string): Promise<PlanData> {
  const answers = await activeAnswers(client, userId);
  if (!answers) return NO_PLAN;
  const { sex, age, job, steps, cardio, trainingDays, trainingMinutes } = answers;
  const basics = waterPlanSchema.safeParse({
    sex, age, job, steps, cardio, trainingDays, trainingMinutes,
  });
  return {
    plan: basics.success ? basics.data : null,
    weightKg: Number(answers.weightKg) || null,
    careful: Boolean(answers.gentle || answers.lowSodium),
  };
}

/** Su meta de agua y de qué sale. */
export async function readWaterGoal(
  client: WellbeingStoreClient,
  userId: string,
  today: string,
): Promise<{
  goal: WaterGoal;
  answers: WaterAnswers | null;
  plan: WaterBasics | null;
  weightKg: number | null;
  stale: boolean;
}> {
  const [answers, data, weighed] = await Promise.all([
    getWaterProfile(client, userId),
    planData(client, userId).catch(() => null),
    latestWeightKg(client, userId),
  ]);
  // Sin saber qué dice su plan no se inventa una meta, salvo que ya haya contestado lo necesario.
  if (!data && !answers?.basics && (answers?.doctor ?? null) === null) throw new Error('water_plan_failed');
  const { plan, weightKg: planned, careful } = data ?? NO_PLAN;
  // Hasta que se pese en la app, vale el peso con que armó su plan.
  const weightKg = weighed ?? planned;
  return {
    goal: waterGoalOf(weightKg, plan, answers, careful),
    answers,
    plan,
    weightKg,
    stale: isStale(answers, today),
  };
}

/** Las últimas noches y el agua de hoy: lo que usan Hoy y el entreno. */
export async function getRest(
  client: WellbeingStoreClient,
  userId: string,
  now: Date = new Date(),
): Promise<Rest> {
  const date = toLocalDate(now);
  const [nights, water, { goal, stale }] = await Promise.all([
    getSleepLogs(client, userId, addDays(date, -USUAL_DAYS), addDays(date, 1)),
    getWaterDays(client, userId, addDays(date, -7), addDays(date, 1)),
    readWaterGoal(client, userId, date),
  ]);
  return {
    nights: nights.map(({ logDate, sleepHours }) => ({ logDate, sleepHours })),
    water: {
      days: water,
      goalMl: goal.baseMl,
      trainingMl: goal.trainingMl,
      source: goal.source,
      stale,
    },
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
