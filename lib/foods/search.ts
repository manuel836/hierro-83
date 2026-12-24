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

/** Porción casera: «1 pieza» = 50 g. */
export interface FoodPortionDef {
  label: string;
  grams: number;
}

export interface FoodRow {
  id?: string;
  user_id: string | null;
  name: string;
  source: 'custom' | 'seed' | 'barcode';
  barcode?: string | null;
  brand?: string;
  category?: string;
  portions?: FoodPortionDef[];
  slug?: string | null;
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

/** Búsqueda por texto (nombre o marca), combinable con visibilidad. */
export function searchFoods(
  rows: FoodRow[],
  options: FoodSearchOptions = {},
): FoodRow[] {
  const { q, userId } = options;
  let found = userId ? visibleFoods(rows, userId) : rows;

  const query = q ? normalize(q) : '';
  if (query) {
    const words = query.split(/\s+/);
    // Primero los que empiezan por lo escrito; a igualdad, el más corto.
    const rank = (row: FoodRow) => {
      const name = normalize(row.name);
      const place = name.startsWith(query) ? 0 : name.includes(query) ? 1 : 2;
      return place * 1000 + name.length;
    };
    found = found
      .filter((row) => {
        const text = normalize(`${row.name} ${row.brand ?? ''}`);
        return words.every((word) => text.includes(word));
      })
      .sort((a, b) => rank(a) - rank(b));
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

export type PortionUnit =
  | { kind: 'servings' }
  | { kind: 'grams' }
  | { kind: 'portion'; grams: number };

/**
 * Porciones que se guardan (servings = gramos / serving_g), con los dos
 * decimales de la columna. null si la cantidad no se puede registrar.
 */
export function servingsFor(
  unit: PortionUnit,
  amount: number,
  servingG: number,
): number | null {
  if (!(amount > 0) || !(servingG > 0)) return null;
  const raw =
    unit.kind === 'servings'
      ? amount
      : unit.kind === 'grams'
        ? amount / servingG
        : (amount * unit.grams) / servingG;
  const servings = Math.round(raw * 100) / 100;
  return servings >= 0.01 && servings <= 100 ? servings : null;
}

/**
 * Lo que deja el botón «+» o «−»: de una en una y, por debajo de una, de media en
 * media; los gramos, de diez en diez. «−» nunca sube.
 */
export function nudgeAmount(amount: number, direction: 1 | -1, grams: boolean): number {
  if (!(amount > 0)) return grams ? 10 : 1;
  const least = grams ? 10 : 0.5;
  const small = amount < 1 || (amount === 1 && direction < 0);
  const next = amount + direction * (grams ? 10 : small ? 0.5 : 1);
  const kept = direction < 0 ? Math.max(next, Math.min(amount, least)) : next;
  return Math.round(kept * 100) / 100;
}

export function gramsFor(servings: number, servingG: number): number {
  return Math.round(servings * servingG * 10) / 10;
}
