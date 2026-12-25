/** Comidas guardadas («mi desayuno»). RLS: cada quien las suyas. */
import type { DbClient } from '../db/client';
import { chunks, fetchAll } from '../foods/paging';
import { gramsFor, scaleFoodMacros } from '../foods/search';
import type { SavedMealCreateInput, SavedMealLogInput } from '../validation/meal';
import { NutritionError } from './errors';
import { stableId } from './stable-id';
import { getFoodsByIds, listDayLogs, logMany } from './store';
import { sumDayTotals, type MacroTotals } from './totals';

export interface SavedMeal {
  id: string;
  name: string;
  items: Array<{ foodId: string; foodName: string; servings: number; grams: number }>;
  /** Con los valores actuales de cada alimento. */
  totals: MacroTotals;
}

interface ItemRow {
  id: string;
  meal_id: string;
  food_id: string;
  servings: number | string;
  position: number;
}

async function itemsOf(db: DbClient, mealIds: string[]): Promise<ItemRow[]> {
  const rows: ItemRow[] = [];
  for (const batch of chunks(mealIds)) {
    rows.push(
      ...(await fetchAll<ItemRow>(
        () =>
          db
            .from('saved_meal_items')
            .select('id,meal_id,food_id,servings,position')
            .in('meal_id', batch)
            .order('position')
            .order('id'),
        'meal_list_failed',
      )),
    );
  }
  return rows.sort((a, b) => a.position - b.position);
}

export async function listSavedMeals(db: DbClient, userId: string): Promise<SavedMeal[]> {
  const meals = await fetchAll<{ id: string; name: string }>(
    () =>
      db
        .from('saved_meals')
        .select('id,name')
        .eq('user_id', userId)
        .order('name')
        .order('id'),
    'meal_list_failed',
  );
  const items = await itemsOf(db, meals.map((m) => m.id));
  const foods = await getFoodsByIds(db, [...new Set(items.map((i) => i.food_id))]);
  return meals.map((meal) => {
    const own = items.flatMap((item) => {
      const food = foods.get(item.food_id);
      return item.meal_id === meal.id && food
        ? [{ food, servings: Number(item.servings) }]
        : [];
    });
    return {
      id: meal.id,
      name: meal.name,
      items: own.map(({ food, servings }) => ({
        foodId: food.id!,
        foodName: food.name,
        servings,
        grams: gramsFor(servings, Number(food.serving_g)),
      })),
      totals: sumDayTotals(own.map(({ food, servings }) => scaleFoodMacros(food, servings))),
    };
  });
}

/** Guarda lo registrado en una comida de un día. */
export async function createSavedMeal(
  db: DbClient,
  userId: string,
  input: SavedMealCreateInput,
): Promise<{ id: string; name: string }> {
  const logs = (await listDayLogs(db, userId, input.date)).filter(
    (log) => log.meal === input.meal,
  );
  if (logs.length === 0) throw new NutritionError(404, 'meal_empty');
  const { data, error } = await db
    .from('saved_meals')
    .insert({ ...(input.id && { id: input.id }), user_id: userId, name: input.name })
    .select('id,name')
    .single();
  let meal = data as { id: string; name: string } | null;
  const retried = error?.code === '23505' && input.id !== undefined;
  if (retried) {
    const { data: own, error: ownError } = await db
      .from('saved_meals')
      .select('id,name')
      .eq('id', input.id!)
      .eq('user_id', userId)
      .limit(1);
    if (ownError) throw new Error('meal_create_failed');
    meal = ((own ?? []) as Array<{ id: string; name: string }>)[0] ?? null;
    if (!meal) throw new NutritionError(409, 'id_in_use');
    if ((await itemsOf(db, [meal.id])).length > 0) return meal;
  } else if (error || !meal) {
    throw new Error('meal_create_failed');
  }
  // Ids fijos: dos intentos a la vez no duplican los elementos.
  const rows = [];
  for (const [position, log] of logs.entries()) {
    rows.push({
      id: await stableId(meal!.id, `item:${position}`),
      meal_id: meal!.id,
      food_id: log.foodId,
      servings: log.servings,
      position,
    });
  }
  const { error: itemsError } = await db
    .from('saved_meal_items')
    .upsert(rows, { onConflict: 'id', ignoreDuplicates: true });
  if (itemsError) {
    // Una comida de un intento anterior se conserva: reintentar la completa.
    if (!retried) await db.from('saved_meals').delete().eq('id', meal!.id).eq('user_id', userId);
    throw new Error('meal_create_failed');
  }
  return meal!;
}

export async function renameSavedMeal(
  db: DbClient,
  userId: string,
  mealId: string,
  name: string,
): Promise<void> {
  const { data, error } = await db
    .from('saved_meals')
    .update({ name, updated_at: new Date().toISOString() })
    .eq('id', mealId)
    .eq('user_id', userId)
    .select('id');
  if (error) throw new Error('meal_update_failed');
  if (!(data as unknown[] | null)?.length) throw new NutritionError(404, 'not_found');
}

export async function deleteSavedMeal(
  db: DbClient,
  userId: string,
  mealId: string,
): Promise<void> {
  const { data, error } = await db
    .from('saved_meals')
    .delete()
    .eq('id', mealId)
    .eq('user_id', userId)
    .select('id');
  if (error) throw new Error('meal_delete_failed');
  if (!(data as unknown[] | null)?.length) throw new NutritionError(404, 'not_found');
}

export async function logSavedMeal(
  db: DbClient,
  userId: string,
  mealId: string,
  input: SavedMealLogInput,
): Promise<number> {
  const { data, error } = await db
    .from('saved_meals')
    .select('id')
    .eq('id', mealId)
    .eq('user_id', userId)
    .limit(1);
  if (error) throw new Error('meal_log_failed');
  if (!(data as unknown[] | null)?.length) throw new NutritionError(404, 'not_found');
  const items = await itemsOf(db, [mealId]);
  if (items.length === 0) throw new NutritionError(404, 'meal_empty');
  return logMany(
    db,
    userId,
    input.date,
    items.map((item) => ({
      key: `${input.date}:${input.meal}:${item.id}`,
      foodId: item.food_id,
      meal: input.meal,
      servings: Number(item.servings),
    })),
    input.requestId,
  );
}
