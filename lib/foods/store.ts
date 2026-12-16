/**
 * Acceso a datos de alimentos y objetivos — Hierro 83 (T5).
 *
 * El cliente Supabase es inyectable (patrón T0/T1): las rutas
 * pasan getSupabaseClient(); los tests pasan un cliente falso.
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
import type { SupabaseClient } from '@supabase/supabase-js';
import type { FoodRow } from './search';
import type { AppliesTo, FoodCreateInput, TargetUpsertInput } from '../validation/food';

/** Mínimo que el store necesita del cliente Supabase. */
export type FoodStoreClient = Pick<SupabaseClient, 'from' | 'auth'>;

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
  'id,user_id,name,source,barcode,serving_g,kcal,protein_g,carbs_g,fat_g';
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

/** Base visible para un usuario: semilla + sus propios alimentos. */
export async function listFoods(
  client: FoodStoreClient,
  userId: string,
): Promise<FoodRow[]> {
  const { data, error } = await client
    .from('foods')
    .select(FOOD_COLUMNS)
    .or(`user_id.is.null,user_id.eq.${userId}`)
    .order('name');
  if (error) throw new Error('food_list_failed');
  return (data ?? []) as FoodRow[];
}

/** Crea un alimento propio: user_id siempre es el de la sesión. */
export async function createFood(
  client: FoodStoreClient,
  userId: string,
  input: FoodCreateInput,
): Promise<FoodRow> {
  const { data, error } = await client
    .from('foods')
    .insert({ user_id: userId, source: 'custom', ...input })
    .select(FOOD_COLUMNS)
    .single();
  if (error || !data) throw new Error('food_create_failed');
  return data as FoodRow;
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
