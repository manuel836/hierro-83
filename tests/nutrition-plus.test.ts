import { describe, expect, test } from 'vitest';
import { isComplete, lookupBarcode, toProposal } from '../lib/foods/openfoodfacts';
import { gramsFor, nudgeAmount, searchFoods, servingsFor, type FoodRow } from '../lib/foods/search';
import {
  createFood,
  findOwnByBarcode,
  listFavoriteIds,
  listFoods,
  rankRecent,
  setFavorite,
  setFoodHidden,
  updateFood,
} from '../lib/foods/store';
import {
  copyLogs,
  listDayLogs,
  logFood,
  patchLog,
  setLogDeleted,
  suggestDayType,
  weekSummary,
} from '../lib/nutrition/store';
import { stableId } from '../lib/nutrition/stable-id';
import {
  createSavedMeal,
  deleteSavedMeal,
  listSavedMeals,
  logSavedMeal,
  renameSavedMeal,
} from '../lib/nutrition/meals';
import { macroKcal, macrosMismatch } from '../lib/nutrition/totals';
import { barcodeSchema, foodCreateSchema, foodPatchSchema } from '../lib/validation/food';
import { copySchema, logCreateSchema, logPatchSchema } from '../lib/validation/nutrition';
import type { DbClient } from '../lib/db/client';

const ME = 'usuario-manuel';
const OTHER = 'usuario-otro';
const EGG = '00000000-0000-4000-8000-000000000001';
const MINE = '00000000-0000-4000-8000-000000000002';
const REQUEST = '00000000-0000-4000-8000-0000000000aa';

type Row = Record<string, any>;

/** PostgREST en memoria, lo justo para estos stores. */
function fakeDb(seed: Record<string, Row[]> = {}) {
  const tables: Record<string, Row[]> = {
    foods: [
      { id: EGG, user_id: null, name: 'Huevo', serving_g: 50, kcal: 70, protein_g: 6, carbs_g: 0.5, fat_g: 5 },
      { id: MINE, user_id: ME, name: 'Mi salsa', barcode: '12345678', serving_g: 100, kcal: 50, protein_g: 1, carbs_g: 5, fat_g: 2 },
    ],
    food_logs: [],
    favorite_foods: [],
    saved_meals: [],
    saved_meal_items: [],
    workout_sessions: [],
    ...seed,
  };
  let seq = 100;
  const nextId = () => `00000000-0000-4000-8000-000000000${seq++}`;

  function from(table: string) {
    const filters: Array<(r: Row) => boolean> = [];
    let op: 'select' | 'insert' | 'update' | 'delete' | 'upsert' = 'select';
    let payload: any;
    let options: any;
    let max = Infinity;
    const run = (): Row[] => {
      const rows = tables[table];
      const match = rows.filter((r) => filters.every((f) => f(r)));
      if (op === 'insert' || op === 'upsert') {
        const added: Row[] = [];
        for (const item of [payload].flat()) {
          const keys: string[] = options?.onConflict?.split(',') ?? [];
          if (op === 'upsert' && rows.some((r) => keys.every((k) => r[k] === item[k]))) continue;
          const row = { id: nextId(), ...item };
          rows.push(row);
          added.push(row);
        }
        return added;
      }
      if (op === 'update') match.forEach((r) => Object.assign(r, payload));
      if (op === 'delete') tables[table] = rows.filter((r) => !match.includes(r));
      return match.slice(0, max);
    };
    const q: any = {
      select: () => q,
      order: () => q,
      or: () => (filters.push((r) => r.user_id === null || r.user_id === ME), q),
      eq: (k: string, v: unknown) => (filters.push((r) => r[k] === v), q),
      in: (k: string, v: unknown[]) => (filters.push((r) => v.includes(r[k])), q),
      is: (k: string, v: null) => (filters.push((r) => (r[k] ?? null) === v), q),
      not: (k: string, _: 'is', v: null) => (filters.push((r) => (r[k] ?? null) !== v), q),
      gte: (k: string, v: string) => (filters.push((r) => r[k] >= v), q),
      lte: (k: string, v: string) => (filters.push((r) => r[k] <= v), q),
      lt: (k: string, v: string) => (filters.push((r) => r[k] < v), q),
      limit: (n: number) => ((max = n), q),
      insert: (row: unknown) => ((op = 'insert'), (payload = row), q),
      upsert: (row: unknown, o: unknown) => ((op = 'upsert'), (payload = row), (options = o), q),
      update: (row: unknown) => ((op = 'update'), (payload = row), q),
      delete: () => ((op = 'delete'), q),
      single: async () => {
        const data = run()[0] ?? null;
        return { data, error: data ? null : { message: 'not found' } };
      },
      then: (resolve: (v: unknown) => void) => resolve({ data: run(), error: null }),
    };
    return q;
  }
  return { tables, db: { from } as unknown as DbClient };
}

const log = (over: Row) => ({
  id: over.id,
  client_id: `c-${over.id}`,
  user_id: ME,
  food_id: EGG,
  log_date: '2026-12-10',
  meal: 'desayuno',
  servings: 2,
  kcal: 140,
  protein_g: 12,
  carbs_g: 1,
  fat_g: 10,
  ...over,
});

describe('Open Food Facts: conversión', () => {
  const base = {
    product_name: 'Cereal',
    brands: 'Marca',
    nutriments: { 'energy-kcal_100g': 380, proteins_100g: 8, carbohydrates_100g: 80, fat_100g: 2 },
  };

  test('valores por 100 g, sodio en mg y porción del envase', () => {
    const p = toProposal('12345678', {
      ...base,
      product_name_es: 'Cereal de maíz',
      nutriments: { ...base.nutriments, sodium_100g: 0.4 },
      serving_quantity: '30',
      serving_size: '1 taza (30 g)',
    });
    expect(p).toMatchObject({ name: 'Cereal de maíz', serving_g: 100, kcal: 380, protein_g: 8 });
    expect(p.micronutrients).toEqual({ sodium_mg: 400 });
    expect(p.portions).toEqual([{ label: '1 taza (30 g)', grams: 30 }]);
    expect(isComplete(p)).toBe(true);
  });

  test('solo kJ: divide entre 4.184; cadenas se convierten', () => {
    const p = toProposal('1', {
      ...base,
      nutriments: { energy_100g: '418.4', proteins_100g: '1,5', carbohydrates_100g: '2', fat_100g: '0' },
    });
    expect(p.kcal).toBe(100);
    expect(p.protein_g).toBe(1.5);
    expect(p.fat_g).toBe(0);
  });

  test('negativos, imposibles y textos vacíos cuentan como ausentes', () => {
    const p = toProposal('1', {
      product_name: '   ',
      product_name_es: '',
      brands: 42,
      nutriments: { 'energy-kcal_100g': -5, proteins_100g: 500, carbohydrates_100g: 'mucho', fat_100g: NaN },
      serving_quantity: -1,
    });
    expect(p).toMatchObject({ name: '', brand: '', kcal: null, protein_g: null, carbs_g: null, fat_g: null });
    expect(p.portions).toEqual([]);
    expect(isComplete(p)).toBe(false);
  });

  test('macros que suman más de 100 g se descartan y los textos se recortan', () => {
    const p = toProposal('1', {
      product_name: `A\u0000${'x'.repeat(300)}`,
      nutriments: { proteins_100g: 60, carbohydrates_100g: 60, fat_100g: 1 },
    });
    expect(p.name.length).toBeLessThanOrEqual(100);
    expect(p.name).not.toContain('\u0000');
    expect(p.protein_g).toBeNull();
  });

  const reply = (status: number, body: unknown) =>
    (async () => new Response(JSON.stringify(body), { status })) as unknown as typeof fetch;

  test('resultados de la consulta, con fetch simulado', async () => {
    expect((await lookupBarcode('1', reply(200, { status: 1, product: base }))).kind).toBe('found');
    expect((await lookupBarcode('1', reply(200, { status: 1, product: {} }))).kind).toBe('incomplete');
    expect((await lookupBarcode('1', reply(404, { status: 0 }))).kind).toBe('not_found');
    expect((await lookupBarcode('1', reply(200, { status: 0 }))).kind).toBe('not_found');
    expect((await lookupBarcode('1', reply(503, {}))).kind).toBe('failed');
    const offline = (async () => {
      throw new Error('timeout');
    }) as unknown as typeof fetch;
    expect((await lookupBarcode('1', offline)).kind).toBe('failed');
  });

  test('pide con User-Agent propio', async () => {
    let seen: RequestInit | undefined;
    await lookupBarcode('12345678', (async (_url: string, init: RequestInit) => {
      seen = init;
      return new Response('{}', { status: 404 });
    }) as unknown as typeof fetch);
    expect((seen?.headers as Record<string, string>)['User-Agent']).toBe(
      'Hierro83/1.0 (https://hierro-83.vercel.app)',
    );
  });

  test('código de 8 a 14 dígitos', () => {
    expect(barcodeSchema.safeParse('12345678').success).toBe(true);
    expect(barcodeSchema.safeParse('1234567').success).toBe(false);
    expect(barcodeSchema.safeParse('1'.repeat(15)).success).toBe(false);
    expect(barcodeSchema.safeParse('1234567a').success).toBe(false);
  });
});

describe('porciones', () => {
  test('porciones, gramos y porción casera dan servings', () => {
    expect(servingsFor({ kind: 'servings' }, 2, 100)).toBe(2);
    expect(servingsFor({ kind: 'grams' }, 150, 50)).toBe(3);
    expect(servingsFor({ kind: 'portion', grams: 30 }, 2, 100)).toBe(0.6);
    expect(gramsFor(0.6, 100)).toBe(60);
  });

  test('cantidades que la base no admite dan null', () => {
    expect(servingsFor({ kind: 'grams' }, 0, 100)).toBeNull();
    expect(servingsFor({ kind: 'grams' }, 0.1, 100)).toBeNull();
    expect(servingsFor({ kind: 'servings' }, 101, 100)).toBeNull();
    expect(servingsFor({ kind: 'servings' }, NaN, 100)).toBeNull();
  });
});

describe('alimentos', () => {
  test('se busca también por marca', () => {
    const rows = [{ user_id: null, name: 'Yogur', brand: 'Lácteos Sur' }] as FoodRow[];
    expect(searchFoods(rows, { q: 'lacteos' })).toHaveLength(1);
  });

  test('recientes: frecuencia, luego fecha, sin borrados y máximo 20', () => {
    const logs = [
      { food_id: 'a', log_date: '2026-12-01' },
      { food_id: 'b', log_date: '2026-12-02' },
      { food_id: 'c', log_date: '2026-12-03' },
      { food_id: 'a', log_date: '2026-12-01' },
      { food_id: 'd', log_date: '2026-12-09', deleted_at: 'x' },
    ];
    expect(rankRecent(logs)).toEqual(['a', 'c', 'b']);
    const many = Array.from({ length: 30 }, (_, i) => ({ food_id: `${i}`, log_date: '2026-12-01' }));
    expect(rankRecent(many)).toHaveLength(20);
  });

  test('pagina más allá de 500 filas', async () => {
    const all = Array.from({ length: 620 }, (_, i) => ({ id: String(i) }));
    const q: any = {
      select: () => q,
      or: () => q,
      is: () => q,
      order: () => q,
      range: async (a: number, b: number) => ({ data: all.slice(a, b + 1), error: null }),
    };
    expect(await listFoods({ from: () => q } as unknown as DbClient, ME)).toHaveLength(620);
  });

  test('un código ya guardado devuelve el existente sin duplicar', async () => {
    const { db, tables } = fakeDb();
    const food = await createFood(db, ME, {
      name: 'Otra', serving_g: 100, kcal: 1, protein_g: 1, carbs_g: 1, fat_g: 1, barcode: '12345678',
    });
    expect(food.id).toBe(MINE);
    expect(tables.foods).toHaveLength(2);
    const fresh = await createFood(db, ME, {
      name: 'Nueva', serving_g: 100, kcal: 1, protein_g: 1, carbs_g: 1, fat_g: 1, barcode: '87654321',
    });
    expect(fresh.source).toBe('barcode');
  });

  test('borrar: ajeno o compartido 404; el propio no se lista, el diario lo conserva y se puede regresar', async () => {
    const { db } = fakeDb({ food_logs: [log({ id: 'l1', food_id: MINE })] });
    await expect(setFoodHidden(db, ME, EGG, true)).rejects.toMatchObject({ status: 404 });
    await expect(setFoodHidden(db, OTHER, MINE, true)).rejects.toMatchObject({ status: 404 });
    await setFoodHidden(db, ME, MINE, true);
    const { data } = await db.from('foods').select('id').is('hidden_at', null);
    expect(data).toEqual([expect.objectContaining({ id: EGG })]);
    expect(await findOwnByBarcode(db, ME, '12345678')).toBeNull();
    // Su nombre y sus gramos siguen en lo que ya registró.
    expect((await listDayLogs(db, ME, '2026-12-10'))[0]).toMatchObject({ foodName: 'Mi salsa', servingG: 100 });
    await setFoodHidden(db, ME, MINE, false);
    expect(await findOwnByBarcode(db, ME, '12345678')).toMatchObject({ id: MINE });
  });

  test('el código de uno borrado queda libre, y el nuevo empieza de cero', async () => {
    const { db, tables } = fakeDb();
    await setFoodHidden(db, ME, MINE, true);
    const fresh = await createFood(db, ME, {
      name: 'Otra receta', serving_g: 30, kcal: 9, protein_g: 1, carbs_g: 1, fat_g: 0, barcode: '12345678',
    });
    expect(fresh).toMatchObject({ name: 'Otra receta', serving_g: 30, barcode: '12345678' });
    // El borrado conserva su tamaño: de ahí salen los gramos del diario.
    expect(tables.foods.find(({ id }) => id === MINE)).toMatchObject({ serving_g: 100, barcode: null });
  });

  test('si otro teléfono se adelanta con el mismo código, no se lo quita', async () => {
    const { db, tables } = fakeDb({ foods: [] });
    let calls = 0;
    const racing = {
      from: (table: 'foods') => {
        // Entre buscarlo y soltar el código del borrado, aparece.
        calls += 1;
        if (calls === 2) tables.foods.push({ id: MINE, user_id: ME, name: 'Mi salsa', barcode: '12345678', serving_g: 100 });
        return db.from(table);
      },
    } as unknown as DbClient;
    await createFood(racing, ME, { name: 'Otra', serving_g: 30, kcal: 9, protein_g: 1, carbs_g: 1, fat_g: 0, barcode: '12345678' });
    expect(tables.foods.find(({ id }) => id === MINE)).toMatchObject({ barcode: '12345678' });
  });

  test('corregir no cambia el tamaño base, aunque lo pidan', async () => {
    const { db } = fakeDb();
    const patch = foodPatchSchema.parse({ name: 'Mi salsa verde', kcal: 40, serving_g: 30 });
    expect(await updateFood(db, ME, MINE, patch)).toMatchObject({ name: 'Mi salsa verde', kcal: 40, serving_g: 100, protein_g: 1 });
    await expect(updateFood(db, ME, EGG, patch)).rejects.toMatchObject({ status: 404 });
    expect(foodPatchSchema.safeParse({ serving_g: 30 }).success).toBe(false);
  });

  test('corregir con la etiqueta conserva los micronutrientes que ella no trae', async () => {
    const { db, tables } = fakeDb();
    const mine = tables.foods.find(({ id }) => id === MINE)!;
    mine.micronutrients = { iron_mg: 2, sodium_mg: 900 };
    await updateFood(db, ME, MINE, { kcal: 40, micronutrients: { sodium_mg: 400, fiber_g: 1 } });
    expect(mine).toMatchObject({ kcal: 40, micronutrients: { iron_mg: 2, sodium_mg: 400, fiber_g: 1 } });
    // Ajeno o compartido, ni leerlo.
    await expect(updateFood(db, OTHER, MINE, { micronutrients: { sodium_mg: 1 } })).rejects.toMatchObject({ status: 404 });
    expect(mine.micronutrients).toMatchObject({ sodium_mg: 400 });
  });

  test('favoritos: repetir no duplica y se quitan', async () => {
    const { db } = fakeDb();
    await setFavorite(db, ME, EGG, true);
    await setFavorite(db, ME, EGG, true);
    expect(await listFavoriteIds(db, ME)).toEqual([EGG]);
    await setFavorite(db, ME, EGG, false);
    expect(await listFavoriteIds(db, ME)).toEqual([]);
  });

  test('validación de porciones caseras y de la corrección', () => {
    const food = { name: 'a', serving_g: 1, kcal: 1, protein_g: 1, carbs_g: 1, fat_g: 1 };
    expect(foodCreateSchema.safeParse({ ...food, portions: [{ label: '1 pieza', grams: 50 }] }).success).toBe(true);
    expect(foodCreateSchema.safeParse({ ...food, portions: [{ label: '', grams: 0 }] }).success).toBe(false);
    expect(foodPatchSchema.safeParse({}).success).toBe(false);
    expect(foodPatchSchema.safeParse({ name: 'b' }).success).toBe(true);
  });
});

describe('diario', () => {
  test('borrar oculta sin eliminar, y deshacer lo devuelve', async () => {
    const { db, tables } = fakeDb({ food_logs: [log({ id: 'l1' })] });
    await setLogDeleted(db, ME, 'l1', true);
    expect(await listDayLogs(db, ME, '2026-12-10')).toEqual([]);
    await expect(patchLog(db, ME, 'l1', { servings: 1 })).rejects.toThrow('log_not_found');
    expect(tables.food_logs).toHaveLength(1);
    await setLogDeleted(db, ME, 'l1', false);
    expect(await listDayLogs(db, ME, '2026-12-10')).toHaveLength(1);
    await expect(setLogDeleted(db, OTHER, 'l1', true)).rejects.toThrow('log_not_found');
  });

  test('copiar recalcula macros y reintentar no duplica', async () => {
    const { db, tables } = fakeDb({
      food_logs: [
        log({ id: 'l1', kcal: 999 }),
        log({ id: 'l2', meal: 'cena' }),
        log({ id: 'l3', deleted_at: 'x' }),
      ],
    });
    const input = { fromDate: '2026-12-10', toDate: '2026-12-11', requestId: REQUEST };
    expect(await copyLogs(db, ME, input)).toBe(2);
    await copyLogs(db, ME, input);
    const copied = tables.food_logs.filter((r) => r.log_date === '2026-12-11');
    expect(copied.map((r) => r.kcal)).toEqual([140, 140]);
    expect(await copyLogs(db, ME, { ...input, toDate: '2026-12-12', meal: 'cena' })).toBe(1);
    await expect(copyLogs(db, ME, { ...input, fromDate: '2026-01-01' })).rejects.toMatchObject({
      code: 'nothing_to_copy',
    });
    expect(copySchema.safeParse({ fromDate: '2026-12-10', toDate: '2026-12-10' }).success).toBe(false);
  });

  test('ids estables por requestId', async () => {
    expect(await stableId(REQUEST, 'a')).toBe(await stableId(REQUEST, 'a'));
    expect(await stableId(REQUEST, 'a')).not.toBe(await stableId(REQUEST, 'b'));
    expect(await stableId(REQUEST, 'a')).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-8[0-9a-f]{3}-[0-9a-f]{12}$/);
  });

  test('reintentar un registro suelto devuelve el guardado', async () => {
    const saved = log({ id: 'l1', client_id: REQUEST });
    const { db } = fakeDb();
    const conflict = {
      from: (table: string) => {
        if (table === 'foods') return db.from('foods');
        const q: any = {
          select: () => q,
          eq: () => q,
          insert: () => ({
            select: () => ({ single: async () => ({ data: null, error: { code: '23505' } }) }),
          }),
          single: async () => ({ data: saved, error: null }),
        };
        return q;
      },
    } as unknown as DbClient;
    const result = await logFood(conflict, ME, {
      foodId: EGG, logDate: '2026-12-10', meal: 'desayuno', servings: 2, clientId: REQUEST,
    });
    expect(result.id).toBe('l1');
  });

  test('tipo de día: entreno terminado, descanso pasado o normal', async () => {
    const session = (started_at: string, over: Row = {}) => ({ user_id: ME, status: 'completed', started_at, ...over });
    // 03:00 UTC del 11 es el 10 en Ciudad de México.
    const { db } = fakeDb({ workout_sessions: [session('2026-12-11T03:00:00+00:00')] });
    expect(await suggestDayType(db, ME, '2026-12-10', '2026-12-23')).toBe('training');
    expect(await suggestDayType(db, ME, '2026-12-11', '2026-12-23')).toBe('rest');
    expect(await suggestDayType(db, ME, '2026-12-23', '2026-12-23')).toBe('default');
    const active = fakeDb({ workout_sessions: [session('2026-12-10T18:00:00+00:00', { status: 'active' })] });
    expect(await suggestDayType(active.db, ME, '2026-12-10', '2026-12-10')).toBe('default');
    const broken = { from: () => { throw new Error('x'); } } as unknown as DbClient;
    expect(await suggestDayType(broken, ME, '2026-12-10', '2026-12-23')).toBe('default');
  });

  test('promedio: últimos 7 días con registro, sin borrados ni ceros', async () => {
    const days = Array.from({ length: 9 }, (_, i) =>
      log({ id: `d${i}`, log_date: `2026-12-0${i + 1}`, kcal: (i + 1) * 100 }),
    );
    const { db } = fakeDb({ food_logs: [...days, log({ id: 'x', log_date: '2026-12-09', kcal: 5000, deleted_at: 'x' })] });
    const week = await weekSummary(db, ME, '2026-12-20');
    expect(week.daysCounted).toBe(7);
    expect(week.mean.kcal).toBe(600);
    expect((await weekSummary(db, ME, '2026-11-01')).daysCounted).toBe(0);
  });
});

describe('comidas guardadas', () => {
  test('guardar, registrar sin duplicar, renombrar y borrar', async () => {
    const { db, tables } = fakeDb({
      food_logs: [log({ id: 'l1' }), log({ id: 'l2', food_id: MINE, servings: 1 }), log({ id: 'l3', meal: 'cena' })],
    });
    const meal = await createSavedMeal(db, ME, { name: 'Mi desayuno', date: '2026-12-10', meal: 'desayuno' });
    const [saved] = await listSavedMeals(db, ME);
    expect(saved.items.map((i) => i.grams)).toEqual([100, 100]);
    expect(saved.totals.kcal).toBe(190);
    const input = { date: '2026-12-12', meal: 'comida' as const, requestId: REQUEST };
    await logSavedMeal(db, ME, meal.id, input);
    await logSavedMeal(db, ME, meal.id, input);
    expect(tables.food_logs.filter((r) => r.log_date === '2026-12-12')).toHaveLength(2);
    await expect(logSavedMeal(db, OTHER, meal.id, input)).rejects.toMatchObject({ status: 404 });
    await expect(renameSavedMeal(db, OTHER, meal.id, 'x')).rejects.toMatchObject({ status: 404 });
    await renameSavedMeal(db, ME, meal.id, 'Otro');
    expect(tables.saved_meals[0].name).toBe('Otro');
    await deleteSavedMeal(db, ME, meal.id);
    expect(tables.saved_meals).toHaveLength(0);
  });

  test('una comida sin registros no se guarda', async () => {
    const { db } = fakeDb();
    await expect(
      createSavedMeal(db, ME, { name: 'x', date: '2026-12-10', meal: 'cena' }),
    ).rejects.toMatchObject({ code: 'meal_empty' });
  });
});

describe('objetivos', () => {
  test('avisa solo si los macros difieren más de 5 %', () => {
    const t = { kcal: 2600, proteinG: 200, carbsG: 270, fatG: 80 };
    expect(macroKcal(t)).toBe(2600);
    expect(macrosMismatch(t)).toBe(false);
    expect(macrosMismatch({ ...t, kcal: 2400 })).toBe(true);
  });
});

describe('reintentos y entradas límite', () => {
  const input = { name: 'Salsa', serving_g: 100, kcal: 1, protein_g: 1, carbs_g: 1, fat_g: 1 };
  const ID = '00000000-0000-4000-8000-0000000000bb';

  /** Cliente cuyo insert en `table` choca con la llave única. */
  function conflicting(table: string, seed: Record<string, Row[]> = {}) {
    const fake = fakeDb(seed);
    const db = {
      from: (name: string) => {
        const q: any = fake.db.from(name);
        if (name === table) {
          q.insert = () => ({
            select: () => ({ single: async () => ({ data: null, error: { code: '23505' } }) }),
          });
        }
        return q;
      },
    } as unknown as DbClient;
    return { db, tables: fake.tables };
  }

  test('un clientId de un registro borrado da 409 log_deleted', async () => {
    const { db } = conflicting('food_logs', {
      food_logs: [log({ id: 'l1', client_id: REQUEST, deleted_at: 'x' })],
    });
    await expect(
      logFood(db, ME, { foodId: EGG, logDate: '2026-12-10', meal: 'desayuno', servings: 2, clientId: REQUEST }),
    ).rejects.toMatchObject({ status: 409, code: 'log_deleted' });
  });

  test('alimento: el id del cliente es el de la fila', async () => {
    const { db, tables } = fakeDb();
    expect((await createFood(db, ME, { ...input, id: ID })).id).toBe(ID);
    expect(tables.foods).toHaveLength(3);
    expect(foodCreateSchema.safeParse({ ...input, id: 'x' }).success).toBe(false);
    expect(foodPatchSchema.safeParse({ id: ID }).success).toBe(false);
  });

  test('alimento: reintentar devuelve la fila propia; si es ajena, 409', async () => {
    const own = conflicting('foods', { foods: [{ ...input, id: ID, user_id: ME }] });
    expect((await createFood(own.db, ME, { ...input, id: ID })).id).toBe(ID);
    await expect(createFood(own.db, OTHER, { ...input, id: ID })).rejects.toMatchObject({ status: 409 });
  });

  test('comida guardada: reintentar no duplica y completa la que quedó vacía', async () => {
    const body = { id: ID, name: 'Mi desayuno', date: '2026-12-10', meal: 'desayuno' as const };
    const { db, tables } = conflicting('saved_meals', {
      food_logs: [log({ id: 'l1' }), log({ id: 'l2', food_id: MINE })],
      saved_meals: [{ id: ID, user_id: ME, name: 'Mi desayuno' }],
    });
    expect((await createSavedMeal(db, ME, body)).id).toBe(ID);
    await createSavedMeal(db, ME, body);
    expect(tables.saved_meal_items.map((i) => i.meal_id)).toEqual([ID, ID]);
    const foreign = conflicting('saved_meals', {
      food_logs: [log({ id: 'l1' })],
      saved_meals: [{ id: ID, user_id: OTHER, name: 'Ajena' }],
    });
    await expect(createSavedMeal(foreign.db, ME, body)).rejects.toMatchObject({ status: 409 });
    expect(foreign.tables.saved_meal_items).toHaveLength(0);
  });

  test('12 dígitos se guardan y buscan como 13; los ya guardados se encuentran', async () => {
    expect(barcodeSchema.parse('036000291452')).toBe('0036000291452');
    expect(barcodeSchema.parse('12345678')).toBe('12345678');
    expect(foodCreateSchema.parse({ ...input, barcode: '036000291452' }).barcode).toBe('0036000291452');
    const { db } = fakeDb({ foods: [{ ...input, id: MINE, user_id: ME, barcode: '036000291452' }] });
    expect((await findOwnByBarcode(db, ME, '0036000291452'))?.id).toBe(MINE);
  });

  test('sodio sin perder precisión y claves de la biblioteca USDA', () => {
    const p = toProposal('1', { nutriments: { sodium_100g: 0.0428, sugars_100g: 3 } });
    expect(p.micronutrients).toEqual({ sodium_mg: 42.8, sugar_g: 3 });
  });

  test('las porciones se redondean a 2 decimales con mínimo 0.01', () => {
    const body = { foodId: EGG, logDate: '2026-12-10', meal: 'cena' };
    expect(logCreateSchema.parse({ ...body, servings: 1.23456 }).servings).toBe(1.23);
    expect(logCreateSchema.safeParse({ ...body, servings: 0.004 }).success).toBe(false);
    expect(logPatchSchema.parse({ servings: 0.006 }).servings).toBe(0.01);
    expect(logPatchSchema.safeParse({ servings: 0.001 }).success).toBe(false);
  });

  test('respuesta de más de 1 MB: falla; y no sigue redirecciones', async () => {
    let seen: RequestInit | undefined;
    const huge = JSON.stringify({ status: 1, product: { product_name: 'x'.repeat(1024 * 1024) } });
    const result = await lookupBarcode('1', (async (_url: string, init: RequestInit) => {
      seen = init;
      return new Response(huge);
    }) as unknown as typeof fetch);
    expect(result.kind).toBe('failed');
    expect(seen?.redirect).toBe('error');
  });

  test('el recorte no parte caracteres y el resultado se puede guardar', () => {
    const p = toProposal('1', { product_name: `a${'🍎'.repeat(120)}` });
    expect(p.name).toBe(`a${'🍎'.repeat(99)}`);
    expect(foodCreateSchema.safeParse({ ...input, name: p.name }).success).toBe(true);
  });
});

describe('botones de más y menos', () => {
  test.each([
    ['tres huevos, uno menos', 3, -1, false, 2],
    ['una taza, menos', 1, -1, false, 0.5],
    ['media taza, menos', 0.5, -1, false, 0.5],
    ['media taza, más', 0.5, 1, false, 1],
    ['una taza, más', 1, 1, false, 2],
    ['gramos de diez en diez', 85, 1, true, 95],
    ['pocos gramos, menos', 5, -1, true, 5],
    ['campo vacío', NaN, 1, false, 1],
  ] as const)('%s', (_, amount, direction, grams, expected) => {
    expect(nudgeAmount(amount, direction, grams)).toBe(expected);
  });

  test('«−» nunca sube, «+» nunca baja y siempre queda algo', () => {
    for (let cents = 1; cents <= 3000; cents += 7) {
      for (const grams of [true, false]) {
        const amount = cents / 100;
        expect(nudgeAmount(amount, -1, grams)).toBeLessThanOrEqual(amount);
        expect(nudgeAmount(amount, -1, grams)).toBeGreaterThan(0);
        expect(nudgeAmount(amount, 1, grams)).toBeGreaterThan(amount);
      }
    }
  });
});
