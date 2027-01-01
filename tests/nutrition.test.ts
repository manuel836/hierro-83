/**
 * Tests del diario de nutrición F02 (T6, S14).
 *
 * TDD: estos tests se escribieron antes que la implementación.
 * Los totales son puros (sin red): operan sobre registros ya
 * calculados desde los alimentos semilla (T5).
 *
 * NOTA DE VERIFICACIÓN (14 dic 2026): el test del plan decía
 * "día A suma 2633 kcal aprox", pero 2,633 kcal es el PROMEDIO
 * SEMANAL del plan v3.1 (§4: 3×A + 2×B + 2×C, con totales de
 * tabla A 2,619 / B 2,667 / C 2,620). El día A, construido
 * comida por comida con los valores semilla exactos, suma
 * 2,624.04 kcal (220 P / 267.8 C / 74.76 F). Este test afirma
 * el valor semilla real del día A y, aparte, el promedio
 * semanal ≈ 2,635 kcal (2,633 en la tabla, por redondeos de
 * los totales por comida). No se finge que el día A sea 2,633.
 */
import { describe, expect, test } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { SEED_FOODS } from '../lib/foods/seed-foods';
import { scaleFoodMacros, type FoodRow } from '../lib/foods/search';
import {
  dayStatus,
  macroState,
  macroPercent,
  meanOverDays,
  sumDayTotals,
  type MacroTotals,
} from '../lib/nutrition/totals';
import {
  logCreateSchema,
  logPatchSchema,
  dateParamSchema,
  type Meal,
} from '../lib/validation/nutrition';
import {
  listDayLogs,
  logFood,
  patchLog,
  NotFoundError,
  type FoodLogStoreClient,
} from '../lib/nutrition/store';
import { defaultTargetFor } from '../lib/foods/store';

const ROOT = path.resolve(__dirname, '..');
const TARGET = defaultTargetFor('default');
const CHICKEN_ID = '11111111-1111-4111-8111-111111111111';
const RICE_ID = '22222222-2222-4222-8222-222222222222';
const USER_ID = 'usuario-manuel';
const OTHER_USER_ID = 'usuario-otro';

type Entry = { food: string; servings: number; meal: Meal };

/** Día A del plan v3.1 §4, comida por comida, con valores semilla. */
const ENTRIES_A: Entry[] = [
  { food: 'Huevo entero', servings: 4, meal: 'desayuno' },
  { food: 'Frijoles cocidos', servings: 1, meal: 'desayuno' },
  { food: 'Tortilla de maíz', servings: 2, meal: 'desayuno' },
  { food: 'Aguacate', servings: 1, meal: 'desayuno' },
  { food: 'Pechuga de pollo cocida', servings: 2, meal: 'comida' },
  { food: 'Arroz blanco cocido', servings: 1.5, meal: 'comida' },
  { food: 'Ensalada (jitomate, lechuga, pepino)', servings: 1, meal: 'comida' },
  { food: 'Tortilla de maíz', servings: 1, meal: 'comida' },
  { food: 'Aceite vegetal', servings: 1, meal: 'comida' },
  { food: 'Atún en agua drenado', servings: 1, meal: 'pre-entreno' },
  { food: 'Tortilla de maíz', servings: 2, meal: 'pre-entreno' },
  { food: 'Plátano', servings: 1, meal: 'pre-entreno' },
  { food: 'Bistec magro cocido', servings: 1.5, meal: 'cena' },
  { food: 'Arroz blanco cocido', servings: 1.7, meal: 'cena' },
  { food: 'Frijoles cocidos', servings: 1.8, meal: 'cena' },
  { food: 'Tortilla de maíz', servings: 1, meal: 'cena' },
  { food: 'Requesón', servings: 1.5, meal: 'snack' },
  { food: 'Cacahuate natural', servings: 1, meal: 'snack' },
  { food: 'Aguacate', servings: 1, meal: 'snack' },
];

/** Día B: igual que A, salvo la cena con pierna-muslo 155 g. */
const ENTRIES_B: Entry[] = ENTRIES_A.map((e) =>
  e.food === 'Bistec magro cocido'
    ? { ...e, food: 'Pierna-muslo cocido sin piel', servings: 1.55 }
    : e,
);

/** Día C: cena con 3 huevos y pre-entreno con 3 huevos (sin atún ni plátano). */
const ENTRIES_C: Entry[] = [
  ...ENTRIES_A.filter(
    (e) => e.food !== 'Atún en agua drenado' && e.food !== 'Plátano',
  ).map((e) =>
    e.food === 'Bistec magro cocido'
      ? { ...e, food: 'Huevo entero', servings: 3 }
      : e,
  ),
  { food: 'Huevo entero', servings: 3, meal: 'pre-entreno' },
];

function totalsOf(entries: Entry[]): MacroTotals {
  return sumDayTotals(
    entries.map((e) => {
      const food = SEED_FOODS.find((f) => f.name === e.food)!;
      return scaleFoodMacros(food, e.servings);
    }),
  );
}

describe('sumDayTotals (plan T6, paso 1a)', () => {
  test('día A suma 2624 kcal aprox con el menú semilla (no 2633: eso es el promedio semanal)', () => {
    const totals = totalsOf(ENTRIES_A);
    expect(totals.kcal).toBeCloseTo(2624.04, 1);
    expect(totals.proteinG).toBeCloseTo(220, 1);
    expect(totals.carbsG).toBeCloseTo(267.8, 1);
    expect(totals.fatG).toBeCloseTo(74.76, 1);
  });

  test('día vacío suma cero en todo', () => {
    expect(sumDayTotals([])).toEqual({
      kcal: 0,
      proteinG: 0,
      carbsG: 0,
      fatG: 0,
    });
  });

  test('suma varios registros sin perder decimales', () => {
    const chicken = SEED_FOODS.find(
      (f) => f.name === 'Pechuga de pollo cocida',
    )!;
    const totals = sumDayTotals([
      scaleFoodMacros(chicken, 2),
      scaleFoodMacros(chicken, 1),
    ]);
    expect(totals.kcal).toBeCloseTo(469.2, 1);
    expect(totals.proteinG).toBeCloseTo(93, 1);
  });
});

describe('dayStatus: un día sin registros no es 0 kcal, es empty', () => {
  test('día sin registros no es 0 kcal: es empty', () => {
    expect(dayStatus([], TARGET)).toBe('empty');
    expect(
      dayStatus({ kcal: 0, proteinG: 0, carbsG: 0, fatG: 0 }, TARGET),
    ).toBe('empty');
  });

  test('día A (2624 de 2600) está en objetivo', () => {
    expect(dayStatus(totalsOf(ENTRIES_A), TARGET)).toBe('on-target');
  });

  test('muy por debajo del objetivo es under, muy por encima es over', () => {
    expect(
      dayStatus({ kcal: 2000, proteinG: 150, carbsG: 200, fatG: 60 }, TARGET),
    ).toBe('under');
    expect(
      dayStatus({ kcal: 3000, proteinG: 220, carbsG: 300, fatG: 90 }, TARGET),
    ).toBe('over');
  });
});

describe('meanOverDays: las medias excluyen días sin registro', () => {
  test('la media solo cuenta días con registro', () => {
    const dayA = totalsOf(ENTRIES_A);
    const dayB = totalsOf(ENTRIES_B);
    const { mean, daysCounted } = meanOverDays([dayA, null, dayB]);
    expect(daysCounted).toBe(1 + 1);
    expect(mean.kcal).toBeCloseTo((2624.04 + 2673.34) / 2, 1);
  });

  test('promedio semanal 3A+2B+2C ≈ 2635 kcal, el 2633 publicado del plan (redondeos de tabla)', () => {
    const week = [
      totalsOf(ENTRIES_A),
      totalsOf(ENTRIES_A),
      totalsOf(ENTRIES_A),
      totalsOf(ENTRIES_B),
      totalsOf(ENTRIES_B),
      totalsOf(ENTRIES_C),
      totalsOf(ENTRIES_C),
    ];
    const { mean, daysCounted } = meanOverDays(week);
    expect(daysCounted).toBe(7);
    expect(mean.kcal).toBeCloseTo(2635.38, 1);
    // Y dentro de la tolerancia del 2633 que publica el plan v3.1.
    expect(Math.abs(mean.kcal - 2633)).toBeLessThan(5);
  });

  test('sin días con registro, la media es cero y daysCounted es 0', () => {
    const { mean, daysCounted } = meanOverDays([null, null]);
    expect(daysCounted).toBe(0);
    expect(mean).toEqual({ kcal: 0, proteinG: 0, carbsG: 0, fatG: 0 });
  });
});

describe('macroPercent', () => {
  test('172 de 200 g es 86 %', () => {
    expect(macroPercent(172, 200)).toBe(86);
  });

  test('por encima del objetivo se recorta a 100 % para la barra', () => {
    expect(macroPercent(250, 200)).toBe(100);
  });

  test('objetivo 0 no divide entre cero', () => {
    expect(macroPercent(10, 0)).toBe(0);
  });
});

describe('validación zod en el borde', () => {
  test('fecha válida YYYY-MM-DD, fecha rota se rechaza', () => {
    expect(dateParamSchema.safeParse('2026-12-14').success).toBe(true);
    expect(dateParamSchema.safeParse('no-fecha').success).toBe(false);
    expect(dateParamSchema.safeParse('2026-13-40').success).toBe(false);
  });

  test('crear registro válido e inválido (porción 0, comida fuera de lista)', () => {
    const valid = {
      foodId: CHICKEN_ID,
      logDate: '2026-12-14',
      meal: 'comida',
      servings: 2,
    };
    expect(logCreateSchema.safeParse(valid).success).toBe(true);
    expect(
      logCreateSchema.safeParse({ ...valid, servings: 0 }).success,
    ).toBe(false);
    expect(
      logCreateSchema.safeParse({ ...valid, meal: 'merienda' }).success,
    ).toBe(false);
    expect(
      logCreateSchema.safeParse({ ...valid, foodId: 'no-uuid' }).success,
    ).toBe(false);
  });

  test('corregir porción: solo porción, solo comida, o nada (nada se rechaza)', () => {
    expect(logPatchSchema.safeParse({ servings: 1 }).success).toBe(true);
    expect(logPatchSchema.safeParse({ meal: 'cena' }).success).toBe(true);
    expect(logPatchSchema.safeParse({}).success).toBe(false);
    expect(logPatchSchema.safeParse({ servings: 0 }).success).toBe(false);
  });
});

describe('store de registros con cliente de datos falso', () => {
  /** Cliente falso con estado en memoria (foods semilla + food_logs). */
  function fakeClient() {
    const foods: FoodRow[] = SEED_FOODS.map((f, i) => ({
      ...f,
      id: `00000000-0000-4000-8000-0000000000${String(10 + i).padStart(2, '0')}`,
    }));
    foods[4].id = CHICKEN_ID;
    foods[3].id = RICE_ID;
    const logs: Record<string, unknown>[] = [];
    let seq = 0;

    function query(table: string) {
      const rows = table === 'foods' ? foods : logs;
      const filters: Array<(r: Record<string, unknown>) => boolean> = [];
      let orderKey = '';
      let mode: 'select' | 'insert' | 'update' = 'select';
      let insertRow: Record<string, unknown> | null = null;
      let updatePatch: Record<string, unknown> | null = null;
      const q: Record<string, unknown> = {
        select: () => q,
        eq: (k: string, v: unknown) => {
          filters.push((r) => r[k] === v);
          return q;
        },
        in: (k: string, vs: unknown[]) => {
          filters.push((r) => vs.includes(r[k]));
          return q;
        },
        order: (k: string) => {
          orderKey = k;
          return q;
        },
        insert: (row: Record<string, unknown>) => {
          mode = 'insert';
          insertRow = row;
          return q;
        },
        update: (patch: Record<string, unknown>) => {
          mode = 'update';
          updatePatch = patch;
          return q;
        },
        single: async () => {
          if (mode === 'insert' && insertRow) {
            seq += 1;
            const row = {
              id: `33333333-3333-4333-8333-3333333333${String(seq).padStart(2, '0')}`,
              ...insertRow,
            };
            logs.push(row);
            return { data: row, error: null };
          }
          if (mode === 'update' && updatePatch) {
            const found = rows.filter((r) =>
              filters.every((f) => f(r as Record<string, unknown>)),
            );
            if (found.length === 0)
              return { data: null, error: { message: 'not found' } };
            Object.assign(found[0], updatePatch);
            return { data: found[0], error: null };
          }
          const found = rows.filter((r) =>
            filters.every((f) => f(r as Record<string, unknown>)),
          );
          if (found.length === 0)
            return { data: null, error: { message: 'not found' } };
          return { data: found[0], error: null };
        },
        then: (
          resolve: (v: {
            data: unknown[];
            error: null;
          }) => void,
        ) => {
          let out = rows.filter((r) =>
            filters.every((f) => f(r as Record<string, unknown>)),
          );
          if (orderKey) {
            out = [...out].sort((a, b) =>
              String(
                (a as Record<string, unknown>)[orderKey] ?? '',
              ).localeCompare(
                String((b as Record<string, unknown>)[orderKey] ?? ''),
              ),
            );
          }
          resolve({ data: out, error: null });
        },
      };
      return q;
    }

    const client = {
      from: (table: string) => query(table),
      auth: {
        getUser: async () => ({
          data: { user: { id: USER_ID } },
          error: null,
        }),
      },
    };
    return {
      client: client as unknown as FoodLogStoreClient,
      logs,
      foods,
    };
  }

  test('corregir la porción recalcula macros (plan T6, paso 1c)', async () => {
    const fake = fakeClient();
    const log = await logFood(fake.client, USER_ID, {
      foodId: CHICKEN_ID,
      logDate: '2026-12-14',
      meal: 'comida',
      servings: 2,
    });
    expect(log.proteinG).toBeCloseTo(62, 1);
    expect(log.kcal).toBeCloseTo(312.8, 1);
    const fixed = await patchLog(fake.client, USER_ID, log.id, {
      servings: 1,
    });
    expect(fixed.proteinG).toBeCloseTo(31, 1);
    expect(fixed.kcal).toBeCloseTo(156.4, 1);
    expect(fixed.servings).toBe(1);
    expect(fake.logs).toHaveLength(1);
  });

  test('corregir solo la comida no cambia los macros', async () => {
    const fake = fakeClient();
    const log = await logFood(fake.client, USER_ID, {
      foodId: RICE_ID,
      logDate: '2026-12-14',
      meal: 'comida',
      servings: 1,
    });
    const fixed = await patchLog(fake.client, USER_ID, log.id, {
      meal: 'cena',
    });
    expect(fixed.meal).toBe('cena');
    expect(fixed.kcal).toBeCloseTo(124.7, 1);
  });

  test('listar el día devuelve los registros con el nombre del alimento', async () => {
    const fake = fakeClient();
    await logFood(fake.client, USER_ID, {
      foodId: CHICKEN_ID,
      logDate: '2026-12-14',
      meal: 'comida',
      servings: 2,
    });
    await logFood(fake.client, USER_ID, {
      foodId: RICE_ID,
      logDate: '2026-12-14',
      meal: 'comida',
      servings: 1,
    });
    const day = await listDayLogs(fake.client, USER_ID, '2026-12-14');
    expect(day).toHaveLength(2);
    expect(day.map((l) => l.foodName)).toContain('Pechuga de pollo cocida');
    const other = await listDayLogs(fake.client, USER_ID, '2026-12-15');
    expect(other).toEqual([]);
  });

  test('registrar con un alimento inexistente falla sin guardar nada', async () => {
    const fake = fakeClient();
    await expect(
      logFood(fake.client, USER_ID, {
        foodId: '99999999-9999-4999-8999-999999999999',
        logDate: '2026-12-14',
        meal: 'comida',
        servings: 1,
      }),
    ).rejects.toThrow('food_not_found');
    expect(fake.logs).toHaveLength(0);
  });

  test('corregir un registro ajeno o inexistente es 404 (NotFoundError)', async () => {
    const fake = fakeClient();
    const log = await logFood(fake.client, USER_ID, {
      foodId: CHICKEN_ID,
      logDate: '2026-12-14',
      meal: 'comida',
      servings: 1,
    });
    await expect(
      patchLog(fake.client, OTHER_USER_ID, log.id, { servings: 2 }),
    ).rejects.toBeInstanceOf(NotFoundError);
    await expect(
      patchLog(fake.client, USER_ID, '99999999-9999-4999-8999-999999999999', {
        servings: 2,
      }),
    ).rejects.toBeInstanceOf(NotFoundError);
  });
});

describe('MacroBar (S14)', () => {
  const src = () =>
    fs.readFileSync(path.join(ROOT, 'components', 'MacroBar.tsx'), 'utf8');

  test('muestra barras por macro con texto "172 g / 200 g" y estados con texto', () => {
    expect(src()).toContain('Sin registros hoy');
    expect(src()).toContain('en objetivo');
    expect(src()).toContain('por debajo');
    expect(src()).toContain('por encima');
    expect(src()).toContain('/ 200 g');
    expect(src()).toContain('kcal');
  });

  test('usa solo clases de tokens, sin hex crudo', () => {
    expect(src()).not.toMatch(/#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})\b/);
    expect(src()).toContain('bg-surface');
    expect(src()).toContain('text-muted');
  });

  test('cada macro va por su meta, no por las calorías', () => {
    expect(macroState('fat', 172, 70)).toBe('over');
    expect(macroState('fat', 77, 70)).toBe('met');
    expect(macroState('carbs', 134, 230)).toBe('under');
    expect(macroState('carbs', 207, 230)).toBe('met');
    // De proteína no sobra.
    expect(macroState('protein', 260, 170)).toBe('met');
    expect(macroState('protein', 152, 170)).toBe('under');
    expect(macroState('fat', 10, 0)).toBe('under');
  });

  test('el estado viene de dayStatus, no de un color', () => {
    expect(src()).toContain('dayStatus');
  });
});

describe('página de nutrición (S14)', () => {
  const src = () =>
    fs.readFileSync(
      path.join(ROOT, 'app', '(tabs)', 'nutricion', 'page.tsx'),
      'utf8',
    );

  test('diario por comida con MacroBar, FoodSearch y corrección de porción', () => {
    expect(src()).toContain('MacroBar');
    expect(src()).toContain('FoodSearch');
    expect(src()).toContain('desayuno');
    expect(src()).toContain('pre-entreno');
    expect(src()).toContain('Sin registros hoy');
  });

  test('usa solo clases de tokens, sin hex crudo', () => {
    expect(src()).not.toMatch(/#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})\b/);
    expect(src()).toContain('bg-bg');
  });
});

describe('rutas sin entorno de Neon', () => {
  test('GET /api/nutrition/[date] con fecha inválida: 400 invalid_input', async () => {
    const { GET } = await import('../app/api/nutrition/[date]/route');
    const res = await GET(new Request('http://localhost/api/nutrition/no-fecha'), {
      params: Promise.resolve({ date: 'no-fecha' }),
    });
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: 'invalid_input' });
  });

  test('GET /api/nutrition/[date] sin entorno: 500 server_error genérico', async () => {
    const { GET } = await import('../app/api/nutrition/[date]/route');
    const res = await GET(
      new Request('http://localhost/api/nutrition/2026-12-14'),
      { params: Promise.resolve({ date: '2026-12-14' }) },
    );
    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({ error: 'server_error' });
  });

  test('POST /api/nutrition/log con body inválido: 400 invalid_input antes de tocar la base', async () => {
    const { POST } = await import('../app/api/nutrition/log/route');
    const res = await POST(
      new Request('http://localhost/api/nutrition/log', {
        method: 'POST',
        body: JSON.stringify({ foodId: 'no-uuid', servings: 0 }),
      }),
    );
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: 'invalid_input' });
  });

  test('POST /api/nutrition/log con body válido sin entorno: 500 server_error genérico', async () => {
    const { POST } = await import('../app/api/nutrition/log/route');
    const res = await POST(
      new Request('http://localhost/api/nutrition/log', {
        method: 'POST',
        body: JSON.stringify({
          foodId: CHICKEN_ID,
          logDate: '2026-12-14',
          meal: 'comida',
          servings: 2,
        }),
      }),
    );
    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({ error: 'server_error' });
  });

  test('PATCH /api/nutrition/log/[id] con body vacío: 400 invalid_input', async () => {
    const { PATCH } = await import('../app/api/nutrition/log/[id]/route');
    const res = await PATCH(
      new Request('http://localhost/api/nutrition/log/123', {
        method: 'PATCH',
        body: JSON.stringify({}),
      }),
      { params: Promise.resolve({ id: '123' }) },
    );
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: 'invalid_input' });
  });

  test('PATCH /api/nutrition/log/[id] con id no-uuid: 400 invalid_input', async () => {
    const { PATCH } = await import('../app/api/nutrition/log/[id]/route');
    const res = await PATCH(
      new Request('http://localhost/api/nutrition/log/no-uuid', {
        method: 'PATCH',
        body: JSON.stringify({ servings: 1 }),
      }),
      { params: Promise.resolve({ id: 'no-uuid' }) },
    );
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: 'invalid_input' });
  });
});
