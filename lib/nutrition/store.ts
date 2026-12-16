/**
 * Acceso a datos del diario de nutrición — Hierro 83 (T6, F02).
 *
 * El cliente Supabase es inyectable (patrón T0/T1/T5): las rutas
 * pasan getSupabaseClient(); los tests pasan un cliente falso.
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
import type { SupabaseClient } from '@supabase/supabase-js';
import { scaleFoodMacros, type FoodRow } from '../foods/search';
import type {
  LogCreateInput,
  LogPatchInput,
  Meal,
} from '../validation/nutrition';

/** Mínimo que el store necesita del cliente Supabase. */
export type FoodLogStoreClient = Pick<SupabaseClient, 'from' | 'auth'>;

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
}

const LOG_COLUMNS =
  'id,client_id,user_id,food_id,log_date,meal,servings,kcal,protein_g,carbs_g,fat_g,created_at,updated_at';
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
  const rows = (data ?? []) as FoodLogRow[];
  if (rows.length === 0) return [];

  const ids = [...new Set(rows.map((r) => r.food_id))];
  const { data: foodData, error: foodError } = await client
    .from('foods')
    .select('id,name')
    .in('id', ids);
  if (foodError) throw new Error('food_log_list_failed');
  const names = new Map(
    ((foodData ?? []) as Array<{ id: string; name: string }>).map((f) => [
      f.id,
      f.name,
    ]),
  );
  return rows.map((row) =>
    toDetail(row, names.get(row.food_id) ?? 'Alimento'),
  );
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
  if (error || !data) throw new Error('food_log_create_failed');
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
