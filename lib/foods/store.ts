/**
 * Acceso a datos de alimentos y objetivos — Hierro 83 (T5).
 *
 * El cliente de datos es inyectable (patrón T0/T1): las rutas
 * pasan getServerClient(); los tests pasan un cliente falso.
 * La visibilidad la impone RLS en la base de datos (user_id null
 * o propio en foods; user_id = auth.uid() en nutrition_targets);
 * el filtro en memoria solo ordena y recorta por búsqueda, nunca
 * amplía lo que RLS permite.
 *
 * Objetivos por defecto = plan v3.1 de Manuel, exactos:
 * default/training 2600/200/270/80, rest (Opción B) 2335/200/215/75.
 * Si no hay fila guardada para un tipo de día, se devuelve el
 * defecto sin persistirlo: el usuario lo fija con PUT.
 */
import type { DbClient } from '../db/client';
import { NutritionError } from '../nutrition/errors';
import { fetchAll } from './paging';
import type { FoodRow } from './search';
import type {
  AppliesTo,
  FoodCreateInput,
  FoodPatchInput,
  TargetUpsertInput,
} from '../validation/food';

/** Mínimo que el store necesita del cliente de datos. */
export type FoodStoreClient = DbClient;

export interface NutritionTarget {
  kcal: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
}

export type TargetsByDay = Record<AppliesTo, NutritionTarget>;

const DEFAULT_TARGETS: TargetsByDay = {
  default: { kcal: 2600, proteinG: 200, carbsG: 270, fatG: 80 },
  training: { kcal: 2600, proteinG: 200, carbsG: 270, fatG: 80 },
  rest: { kcal: 2335, proteinG: 200, carbsG: 215, fatG: 75 },
};

/** Objetivo por defecto para un tipo de día, sin tocar la BD. */
export function defaultTargetFor(appliesTo: AppliesTo): NutritionTarget {
  return { ...DEFAULT_TARGETS[appliesTo] };
}

const FOOD_COLUMNS =
  'id,user_id,name,source,barcode,serving_g,kcal,protein_g,carbs_g,fat_g,brand,category,portions,slug';
const RECENT_DAYS = 30;
export const RECENT_MAX = 20;
const TARGET_COLUMNS = 'applies_to,kcal,protein_g,carbs_g,fat_g,adaptive';

interface TargetRow {
  applies_to: AppliesTo;
  kcal: number;
  protein_g: number;
  carbs_g: number;
  fat_g: number;
  adaptive?: boolean;
}

function toTarget(row: TargetRow): NutritionTarget {
  return {
    kcal: Number(row.kcal),
    proteinG: Number(row.protein_g),
    carbsG: Number(row.carbs_g),
    fatG: Number(row.fat_g),
  };
}

/** Base visible para un usuario: semilla + sus propios alimentos, sin los que borró. */
export async function listFoods(
  client: FoodStoreClient,
  userId: string,
): Promise<FoodRow[]> {
  return fetchAll<FoodRow>(
    () =>
      client
        .from('foods')
        .select(FOOD_COLUMNS)
        .or(`user_id.is.null,user_id.eq.${userId}`)
        .is('hidden_at', null)
        .order('name')
        .order('id'),
    'food_list_failed',
  );
}

/** Los guardados antes de normalizar pueden tener solo 12 dígitos. */
const sameCode = (barcode: string) => (/^0\d{12}$/.test(barcode) ? [barcode, barcode.slice(1)] : [barcode]);

export async function findOwnByBarcode(
  client: FoodStoreClient,
  userId: string,
  barcode: string,
): Promise<FoodRow | null> {
  const { data, error } = await client
    .from('foods')
    .select(FOOD_COLUMNS)
    .eq('user_id', userId)
    .in('barcode', sameCode(barcode))
    .is('hidden_at', null)
    .limit(1);
  if (error) throw new Error('food_list_failed');
  return ((data ?? []) as FoodRow[])[0] ?? null;
}

async function findOwnById(
  client: FoodStoreClient,
  userId: string,
  foodId: string,
): Promise<FoodRow | null> {
  const { data, error } = await client
    .from('foods')
    .select(FOOD_COLUMNS)
    .eq('user_id', userId)
    .eq('id', foodId)
    .limit(1);
  if (error) throw new Error('food_list_failed');
  return ((data ?? []) as FoodRow[])[0] ?? null;
}

/**
 * Crea un alimento propio: user_id siempre es el de la sesión. Con un
 * código o un id que el usuario ya tiene, devuelve el existente.
 */
export async function createFood(
  client: FoodStoreClient,
  userId: string,
  input: FoodCreateInput,
): Promise<FoodRow> {
  const { id, ...fields } = input;
  const barcode = input.barcode || null;
  if (barcode) {
    const existing = await findOwnByBarcode(client, userId, barcode);
    if (existing) return existing;
    // El que borró suelta su código, que no se puede repetir: el nuevo empieza de cero.
    const { error } = await client
      .from('foods')
      .update({ barcode: null })
      .eq('user_id', userId)
      .in('barcode', sameCode(barcode))
      .not('hidden_at', 'is', null);
    if (error) throw new Error('food_create_failed');
  }
  const { data, error } = await client
    .from('foods')
    .insert({
      ...(id && { id }),
      user_id: userId,
      source: barcode ? 'barcode' : 'custom',
      ...fields,
      barcode,
    })
    .select(FOOD_COLUMNS)
    .single();
  if (error || !data) {
    // Ya existe: un reintento, u otra petición se adelantó (índice único).
    if (error?.code === '23505') {
      const existing =
        (id ? await findOwnById(client, userId, id) : null) ??
        (barcode ? await findOwnByBarcode(client, userId, barcode) : null);
      if (existing) return existing;
      if (id) throw new NutritionError(409, 'id_in_use');
    }
    throw new Error('food_create_failed');
  }
  return data as FoodRow;
}

/**
 * Corrige un alimento propio. Los registros ya guardados no cambian, y su tamaño base tampoco: el
 * diario y las comidas guardadas cuentan en porciones de ese tamaño.
 */
export async function updateFood(
  client: FoodStoreClient,
  userId: string,
  foodId: string,
  patch: FoodPatchInput,
): Promise<FoodRow> {
  if (!patch.micronutrients) return changeOwn(client, userId, foodId, patch);
  // La etiqueta trae pocos: los demás que ya tenía se quedan.
  const { data, error } = await client.from('foods').select('micronutrients').eq('id', foodId).eq('user_id', userId).limit(1);
  if (error) throw new Error('food_update_failed');
  const known = ((data ?? []) as { micronutrients: Record<string, number> | null }[])[0]?.micronutrients;
  return changeOwn(client, userId, foodId, { ...patch, micronutrients: { ...known, ...patch.micronutrients } });
}

/**
 * Borra un alimento propio, o lo regresa: deja de salir al buscar, pero la fila se queda porque el
 * diario toma de ahí su nombre.
 */
export async function setFoodHidden(
  client: FoodStoreClient,
  userId: string,
  foodId: string,
  hidden: boolean,
): Promise<FoodRow> {
  return changeOwn(client, userId, foodId, { hidden_at: hidden ? new Date().toISOString() : null });
}

async function changeOwn(
  client: FoodStoreClient,
  userId: string,
  foodId: string,
  fields: object,
): Promise<FoodRow> {
  const { data, error } = await client
    .from('foods')
    .update({ ...fields, updated_at: new Date().toISOString() })
    .eq('id', foodId)
    .eq('user_id', userId)
    .select(FOOD_COLUMNS);
  if (error) throw new Error('food_update_failed');
  const row = ((data ?? []) as FoodRow[])[0];
  if (!row) throw new NutritionError(404, 'not_found');
  return row;
}

export async function listFavoriteIds(
  client: FoodStoreClient,
  userId: string,
): Promise<string[]> {
  const rows = await fetchAll<{ food_id: string }>(
    () =>
      client
        .from('favorite_foods')
        .select('food_id')
        .eq('user_id', userId)
        .order('food_id'),
    'favorite_list_failed',
  );
  return rows.map((row) => row.food_id);
}

export async function setFavorite(
  client: FoodStoreClient,
  userId: string,
  foodId: string,
  favorite: boolean,
): Promise<void> {
  if (!favorite) {
    const { error } = await client
      .from('favorite_foods')
      .delete()
      .eq('user_id', userId)
      .eq('food_id', foodId);
    if (error) throw new Error('favorite_failed');
    return;
  }
  const { data, error: foodError } = await client
    .from('foods')
    .select('id')
    .eq('id', foodId)
    .or(`user_id.is.null,user_id.eq.${userId}`)
    .limit(1);
  if (foodError) throw new Error('favorite_failed');
  if (!data?.length) throw new NutritionError(404, 'not_found');
  const { error } = await client
    .from('favorite_foods')
    .upsert(
      { user_id: userId, food_id: foodId },
      { onConflict: 'user_id,food_id', ignoreDuplicates: true },
    );
  if (error) throw new Error('favorite_failed');
}

export interface RecentLog {
  food_id: string;
  log_date: string;
  deleted_at?: string | null;
}

/** Alimentos distintos, por frecuencia y luego por fecha. */
export function rankRecent(logs: RecentLog[], max = RECENT_MAX): string[] {
  const stats = new Map<string, { count: number; last: string }>();
  for (const log of logs) {
    if (log.deleted_at) continue;
    const s = stats.get(log.food_id) ?? { count: 0, last: '' };
    s.count += 1;
    if (log.log_date > s.last) s.last = log.log_date;
    stats.set(log.food_id, s);
  }
  return [...stats]
    .sort(([, a], [, b]) => b.count - a.count || b.last.localeCompare(a.last))
    .slice(0, max)
    .map(([id]) => id);
}

export interface LoggedServings {
  food_id: string;
  servings: number;
  deleted_at?: string | null;
}

/** Con menos registros no hay costumbre que ofrecer. */
const USUAL_MIN = 3;

/** La cantidad que suele anotar de cada alimento, en porciones: la mediana. */
export function usualServings(logs: LoggedServings[]): Record<string, number> {
  const byFood = new Map<string, number[]>();
  for (const log of logs) {
    if (log.deleted_at) continue;
    byFood.set(log.food_id, [...(byFood.get(log.food_id) ?? []), Number(log.servings)]);
  }
  const usual: Record<string, number> = {};
  for (const [id, all] of byFood) {
    if (all.length < USUAL_MIN) continue;
    all.sort((a, b) => a - b);
    const half = Math.floor(all.length / 2);
    const median = all.length % 2 ? all[half] : (all[half - 1] + all[half]) / 2;
    usual[id] = Math.round(median * 100) / 100;
  }
  return usual;
}

/**
 * Lo de los últimos 30 días: sus alimentos, también los que ya borró (quien los enseña los quita),
 * y cuánto suele anotar de cada uno.
 */
export async function listRecent(
  client: FoodStoreClient,
  userId: string,
  today: string,
): Promise<{ ids: string[]; usual: Record<string, number> }> {
  const since = new Date(`${today}T12:00:00Z`);
  since.setUTCDate(since.getUTCDate() - (RECENT_DAYS - 1));
  const logs = await fetchAll<RecentLog & LoggedServings>(
    () =>
      client
        .from('food_logs')
        .select('food_id,log_date,deleted_at,servings')
        .eq('user_id', userId)
        .gte('log_date', since.toISOString().slice(0, 10))
        .order('log_date', { ascending: false })
        .order('id'),
    'recent_list_failed',
  );
  return { ids: rankRecent(logs, Infinity), usual: usualServings(logs) };
}

/** Objetivo de un tipo de día: fila guardada, o el defecto si no hay. */
export async function getTarget(
  client: FoodStoreClient,
  userId: string,
  appliesTo: AppliesTo,
): Promise<NutritionTarget> {
  const { data, error } = await client
    .from('nutrition_targets')
    .select(TARGET_COLUMNS)
    .eq('user_id', userId)
    .eq('applies_to', appliesTo);
  if (error) throw new Error('target_get_failed');
  const rows = (data ?? []) as TargetRow[];
  if (rows.length === 0) return defaultTargetFor(appliesTo);
  return toTarget(rows[0]);
}

/** Los tres objetivos (default, training, rest), con defectos donde falte. */
export async function getTargets(
  client: FoodStoreClient,
  userId: string,
): Promise<TargetsByDay> {
  const { data, error } = await client
    .from('nutrition_targets')
    .select(TARGET_COLUMNS)
    .eq('user_id', userId);
  if (error) throw new Error('target_get_failed');
  const rows = (data ?? []) as TargetRow[];
  const targets: TargetsByDay = {
    default: defaultTargetFor('default'),
    training: defaultTargetFor('training'),
    rest: defaultTargetFor('rest'),
  };
  for (const row of rows) {
    targets[row.applies_to] = toTarget(row);
  }
  return targets;
}

/**
 * Fija el objetivo de un tipo de día. Un único upsert por el
 * índice único (user_id, applies_to) de schema.sql: un segundo
 * PUT actualiza, no duplica.
 */
export async function upsertTarget(
  client: FoodStoreClient,
  userId: string,
  input: TargetUpsertInput,
): Promise<NutritionTarget> {
  const { data, error } = await client
    .from('nutrition_targets')
    .upsert(
      {
        user_id: userId,
        applies_to: input.appliesTo,
        kcal: input.kcal,
        protein_g: input.proteinG,
        carbs_g: input.carbsG,
        fat_g: input.fatG,
        adaptive: false,
      },
      { onConflict: 'user_id,applies_to' },
    )
    .select(TARGET_COLUMNS)
    .single();
  if (error || !data) throw new Error('target_upsert_failed');
  return toTarget(data as TargetRow);
}
