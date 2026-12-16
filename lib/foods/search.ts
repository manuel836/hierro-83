/**
 * Búsqueda y escalado de alimentos — Hierro 83 (T5).
 *
 * Funciones puras, sin red: operan sobre las filas que devuelve
 * el store (semilla user_id null + propios del usuario). La
 * visibilidad es la regla de RLS en el cliente: un alimento
 * propio solo lo ve su dueño; la semilla la ven todos.
 *
 * La búsqueda ignora mayúsculas y tildes ('ATUN' encuentra
 * 'Atún en agua drenado'). El escalado de porción recalcula los
 * macros desde los valores por porción antes de guardar (T6 lo
 * usa al corregir una porción ya registrada).
 */

export interface FoodRow {
  id?: string;
  user_id: string | null;
  name: string;
  source: 'custom' | 'seed' | 'barcode';
  barcode?: string | null;
  serving_g: number;
  kcal: number;
  protein_g: number;
  carbs_g: number;
  fat_g: number;
}

export interface FoodSearchOptions {
  q?: string;
  /** Si se pasa, se aplica la regla de visibilidad para ese usuario. */
  userId?: string;
}

export interface ScaledMacros {
  kcal: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
}

/** Minúsculas, sin tildes, sin espacios extra. */
export function normalize(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

/** Filas que un usuario puede ver: semilla + sus propios alimentos. */
export function visibleFoods(rows: FoodRow[], userId: string): FoodRow[] {
  return rows.filter((row) => row.user_id === null || row.user_id === userId);
}

/** Búsqueda por texto (nombre), combinable con visibilidad. */
export function searchFoods(
  rows: FoodRow[],
  options: FoodSearchOptions = {},
): FoodRow[] {
  const { q, userId } = options;
  let found = userId ? visibleFoods(rows, userId) : rows;

  const query = q ? normalize(q) : '';
  if (query) {
    found = found.filter((row) => normalize(row.name).includes(query));
  }

  return found;
}

/** Recalcula los macros de un alimento para N porciones. */
export function scaleFoodMacros(food: FoodRow, servings: number): ScaledMacros {
  const round2 = (n: number) => Math.round(n * 100) / 100;
  return {
    kcal: round2(food.kcal * servings),
    proteinG: round2(food.protein_g * servings),
    carbsG: round2(food.carbs_g * servings),
    fatG: round2(food.fat_g * servings),
  };
}
