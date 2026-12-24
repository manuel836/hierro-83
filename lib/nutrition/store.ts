/**
 * Acceso a datos del diario de nutrición — Hierro 83 (T6, F02).
 *
 * El cliente de datos es inyectable (patrón T0/T1/T5): las rutas
 * pasan getServerClient(); los tests pasan un cliente falso.
 * La visibilidad la impone RLS en la base de datos
 * (food_logs.user_id = auth.uid()); el store nunca amplía lo
 * que RLS permite.
 *
 * Regla dura: el PATCH recalcula los macros desde los valores
 * del alimento (T5, scaleFoodMacros), nunca escala los valores
 * ya guardados: corregir una porción no deja totales viejos.
 * El client_id lo genera el servidor si el cliente no lo pasa;
 * es la clave de idempotencia del sync (T8).
 */
import type { DbClient } from '../db/client';
import { chunks, fetchAll } from '../foods/paging';
import { scaleFoodMacros, type FoodRow } from '../foods/search';
import type { AppliesTo } from '../validation/food';
import { NutritionError } from './errors';
import { meanOverDays, sumDayTotals, type MacroTotals } from './totals';
import type {
  CopyInput,
  LogCreateInput,
  LogPatchInput,
  Meal,
} from '../validation/nutrition';

/** Mínimo que el store necesita del cliente de datos. */
export type FoodLogStoreClient = DbClient;

export class NotFoundError extends Error {
  constructor() {
    super('log_not_found');
    this.name = 'NotFoundError';
  }
}

export interface FoodLogDetail {
  id: string;
  clientId: string;
  foodId: string;
  foodName: string;
  logDate: string;
  meal: Meal;
  servings: number;
  kcal: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
}

interface FoodLogRow {
  id: string;
  client_id: string;
  user_id: string;
  food_id: string;
  log_date: string;
  meal: Meal;
  servings: number;
  kcal: number;
  protein_g: number;
  carbs_g: number;
  fat_g: number;
  created_at?: string;
  updated_at?: string;
  deleted_at?: string | null;
}

const LOG_COLUMNS =
  'id,client_id,user_id,food_id,log_date,meal,servings,kcal,protein_g,carbs_g,fat_g,created_at,updated_at,deleted_at';
const FOOD_COLUMNS = 'id,user_id,name,serving_g,kcal,protein_g,carbs_g,fat_g';

function toDetail(row: FoodLogRow, foodName: string): FoodLogDetail {
  return {
    id: row.id,
    clientId: row.client_id,
    foodId: row.food_id,
    foodName,
    logDate: row.log_date,
    meal: row.meal,
    servings: Number(row.servings),
    kcal: Number(row.kcal),
    proteinG: Number(row.protein_g),
    carbsG: Number(row.carbs_g),
    fatG: Number(row.fat_g),
  };
}

async function getFood(
  client: FoodLogStoreClient,
  foodId: string,
): Promise<FoodRow> {
  const { data, error } = await client
    .from('foods')
    .select(FOOD_COLUMNS)
    .eq('id', foodId)
    .single();
  if (error || !data) throw new Error('food_not_found');
  return data as FoodRow;
}

/** Registros de un día, con el nombre del alimento resuelto. */
export async function listDayLogs(
  client: FoodLogStoreClient,
  userId: string,
  logDate: string,
): Promise<FoodLogDetail[]> {
  const { data, error } = await client
    .from('food_logs')
    .select(LOG_COLUMNS)
    .eq('user_id', userId)
    .eq('log_date', logDate)
    .order('created_at');
  if (error) throw new Error('food_log_list_failed');
  const rows = ((data ?? []) as FoodLogRow[]).filter((r) => !r.deleted_at);
  if (rows.length === 0) return [];

  const ids = [...new Set(rows.map((r) => r.food_id))];
  const foods = await getFoodsByIds(client, ids);
  return rows.map((row) =>
    toDetail(row, foods.get(row.food_id)?.name ?? 'Alimento'),
  );
}

export async function getFoodsByIds(
  client: FoodLogStoreClient,
  ids: string[],
): Promise<Map<string, FoodRow>> {
  const foods = new Map<string, FoodRow>();
  for (const batch of chunks(ids)) {
    const { data, error } = await client
      .from('foods')
      .select(FOOD_COLUMNS)
      .in('id', batch);
    if (error) throw new Error('food_log_list_failed');
    for (const food of (data ?? []) as FoodRow[]) foods.set(food.id!, food);
  }
  return foods;
}

/** Registra una comida: los macros se calculan del alimento, no del cliente. */
export async function logFood(
  client: FoodLogStoreClient,
  userId: string,
  input: LogCreateInput,
): Promise<FoodLogDetail> {
  const food = await getFood(client, input.foodId);
  const macros = scaleFoodMacros(food, input.servings);
  const { data, error } = await client
    .from('food_logs')
    .insert({
      client_id: input.clientId ?? globalThis.crypto.randomUUID(),
      user_id: userId,
      food_id: input.foodId,
      log_date: input.logDate,
      meal: input.meal,
      servings: input.servings,
      kcal: macros.kcal,
      protein_g: macros.proteinG,
      carbs_g: macros.carbsG,
      fat_g: macros.fatG,
    })
    .select(LOG_COLUMNS)
    .single();
  if (error || !data) {
    // Reintento de un registro que sí llegó: se devuelve el guardado.
    if (error?.code === '23505' && input.clientId) {
      const { data: saved } = await client
        .from('food_logs')
        .select(LOG_COLUMNS)
        .eq('client_id', input.clientId)
        .eq('user_id', userId)
        .single();
      if (saved) {
        // Ese registro se borró: no cuenta como guardado.
        if ((saved as FoodLogRow).deleted_at) throw new NutritionError(409, 'log_deleted');
        return toDetail(saved as FoodLogRow, food.name);
      }
    }
    throw new Error('food_log_create_failed');
  }
  return toDetail(data as FoodLogRow, food.name);
}

/**
 * Corrige un registro. Si cambia la porción, los macros se
 * recalculan desde los valores del alimento; si solo cambia la
 * comida, los macros quedan como estaban.
 */
export async function patchLog(
  client: FoodLogStoreClient,
  userId: string,
  logId: string,
  patch: LogPatchInput,
): Promise<FoodLogDetail> {
  const { data: existing, error: existingError } = await client
    .from('food_logs')
    .select(LOG_COLUMNS)
    .eq('id', logId)
    .eq('user_id', userId)
    .single();
  if (existingError || !existing) throw new NotFoundError();
  const row = existing as FoodLogRow;
  if (row.deleted_at) throw new NotFoundError();

  const update: Record<string, unknown> = {
    updated_at: new Date().toISOString(),
  };
  if (patch.meal !== undefined) update.meal = patch.meal;
  let foodName: string | null = null;
  if (patch.servings !== undefined) {
    const food = await getFood(client, row.food_id);
    foodName = food.name;
    const macros = scaleFoodMacros(food, patch.servings);
    update.servings = patch.servings;
    update.kcal = macros.kcal;
    update.protein_g = macros.proteinG;
    update.carbs_g = macros.carbsG;
    update.fat_g = macros.fatG;
  }

  const { data, error } = await client
    .from('food_logs')
    .update(update)
    .eq('id', logId)
    .eq('user_id', userId)
    .select(LOG_COLUMNS)
    .single();
  if (error || !data) throw new NotFoundError();
  if (foodName === null) {
    const food = await getFood(client, row.food_id);
    foodName = food.name;
  }
  return toDetail(data as FoodLogRow, foodName);
}

/** Borrado suave y su «Deshacer»: la fila se conserva. */
export async function setLogDeleted(
  client: FoodLogStoreClient,
  userId: string,
  logId: string,
  deleted: boolean,
): Promise<void> {
  const now = new Date().toISOString();
  const { data, error } = await client
    .from('food_logs')
    .update({ deleted_at: deleted ? now : null, updated_at: now })
    .eq('id', logId)
    .eq('user_id', userId)
    .select('id');
  if (error) throw new Error('food_log_delete_failed');
  if (!(data as unknown[] | null)?.length) throw new NotFoundError();
}

/** UUID determinista: el mismo requestId produce los mismos client_id. */
export async function stableId(requestId: string, key: string): Promise<string> {
  const bytes = new Uint8Array(
    await globalThis.crypto.subtle.digest(
      'SHA-256',
      new TextEncoder().encode(`${requestId}:${key}`),
    ),
  );
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-5${hex.slice(13, 16)}-8${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}

export interface BulkItem {
  /** Distingue cada fila dentro de la misma petición. */
  key: string;
  foodId: string;
  meal: Meal;
  servings: number;
}

/**
 * Registra varios alimentos de una vez. Los macros salen del alimento;
 * repetir la petición con el mismo requestId no duplica ni revive lo
 * borrado. Devuelve cuántos registros abarca la petición.
 */
export async function logMany(
  client: FoodLogStoreClient,
  userId: string,
  logDate: string,
  items: BulkItem[],
  requestId: string = globalThis.crypto.randomUUID(),
): Promise<number> {
  const foods = await getFoodsByIds(client, [...new Set(items.map((i) => i.foodId))]);
  const rows = [];
  for (const item of items) {
    const food = foods.get(item.foodId);
    if (!food) throw new NutritionError(404, 'not_found');
    const macros = scaleFoodMacros(food, item.servings);
    rows.push({
      client_id: await stableId(requestId, item.key),
      user_id: userId,
      food_id: item.foodId,
      log_date: logDate,
      meal: item.meal,
      servings: item.servings,
      kcal: macros.kcal,
      protein_g: macros.proteinG,
      carbs_g: macros.carbsG,
      fat_g: macros.fatG,
    });
  }
  const { error } = await client
    .from('food_logs')
    .upsert(rows, { onConflict: 'client_id', ignoreDuplicates: true });
  if (error) throw new Error('food_log_create_failed');
  return rows.length;
}

/** Copia un día (o una de sus comidas) a otra fecha. */
export async function copyLogs(
  client: FoodLogStoreClient,
  userId: string,
  input: CopyInput,
): Promise<number> {
  const source = (await listDayLogs(client, userId, input.fromDate)).filter(
    (log) => !input.meal || log.meal === input.meal,
  );
  if (source.length === 0) throw new NutritionError(404, 'nothing_to_copy');
  return logMany(
    client,
    userId,
    input.toDate,
    source.map((log) => ({
      key: `${input.toDate}:${log.id}`,
      foodId: log.foodId,
      meal: log.meal,
      servings: log.servings,
    })),
    input.requestId,
  );
}

/** Fecha local (America/Mexico_City) de un instante, YYYY-MM-DD. */
export function localDate(instant: Date | string = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Mexico_City',
  }).format(new Date(instant));
}

/**
 * Tipo de objetivo que corresponde a un día: entreno si tiene una sesión
 * terminada, descanso si ya pasó sin entreno. Ante un error, el normal.
 */
export async function suggestDayType(
  client: FoodLogStoreClient,
  userId: string,
  date: string,
  today: string = localDate(),
): Promise<AppliesTo> {
  try {
    const at = (days: number) => {
      const d = new Date(`${date}T00:00:00Z`);
      d.setUTCDate(d.getUTCDate() + days);
      return d.toISOString();
    };
    const { data, error } = await client
      .from('workout_sessions')
      .select('started_at,deleted_at')
      .eq('user_id', userId)
      .eq('status', 'completed')
      .gte('started_at', at(-1))
      .lt('started_at', at(2));
    if (error) return 'default';
    const trained = (
      (data ?? []) as Array<{ started_at: string; deleted_at?: string | null }>
    ).some((s) => !s.deleted_at && localDate(s.started_at) === date);
    if (trained) return 'training';
    return date < today ? 'rest' : 'default';
  } catch {
    return 'default';
  }
}

export interface WeekSummary {
  mean: MacroTotals;
  daysCounted: number;
}

/** Media de los últimos 7 días CON registro hasta `date`. */
export async function weekSummary(
  client: FoodLogStoreClient,
  userId: string,
  date: string,
): Promise<WeekSummary> {
  const rows = await fetchAll<FoodLogRow>(
    () =>
      client
        .from('food_logs')
        .select(LOG_COLUMNS)
        .eq('user_id', userId)
        .lte('log_date', date)
        // Ventana acotada: sin ella se leería todo el historial.
        .gte('log_date', `${Number(date.slice(0, 4)) - 1}${date.slice(4, 7)}-01`)
        .order('log_date', { ascending: false })
        .order('id'),
    'food_log_list_failed',
  );
  const days = new Map<string, MacroTotals[]>();
  for (const row of rows) {
    if (row.deleted_at) continue;
    const list = days.get(row.log_date) ?? [];
    list.push(toDetail(row, ''));
    days.set(row.log_date, list);
  }
  const last = [...days.keys()].sort().slice(-7);
  return meanOverDays(last.map((day) => sumDayTotals(days.get(day)!)));
}
