/**
 * Tests de objetivos y búsqueda de alimentos (T5, S15).
 *
 * TDD: estos tests se escribieron antes que la implementación.
 * La búsqueda y el escalado de porciones son puros (sin red):
 * operan sobre las filas que devuelve el store (semilla user_id
 * null + propios del usuario). La visibilidad es la regla de RLS
 * en el cliente: un alimento propio solo lo ve su dueño; la
 * semilla la ven todos. Los objetivos por defecto son los del
 * plan v3.1 de Manuel, exactos, no inventados.
 */
import { describe, expect, test } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { SEED_FOODS } from '../lib/foods/seed-foods';
import {
  scaleFoodMacros,
  searchFoods,
  visibleFoods,
  type FoodRow,
} from '../lib/foods/search';
import {
  foodCreateSchema,
  foodQuerySchema,
  targetUpsertSchema,
} from '../lib/validation/food';
import {
  defaultTargetFor,
  getTarget,
  getTargets,
  listFoods,
  upsertTarget,
  createFood,
  type FoodStoreClient,
} from '../lib/foods/store';

const ROOT = path.resolve(__dirname, '..');

/** Alimento propio de otro usuario: no debe verse nunca. */
const OTHER_USER_FOOD: FoodRow = {
  id: '00000000-0000-4000-8000-0000000000b1',
  user_id: 'usuario-otro',
  name: 'Mi salsa rara',
  source: 'custom',
  serving_g: 100,
  kcal: 50,
  protein_g: 1,
  carbs_g: 5,
  fat_g: 2,
};

/** Alimento propio de Manuel. */
const OWN_FOOD: FoodRow = {
  id: '00000000-0000-4000-8000-0000000000b2',
  user_id: 'usuario-manuel',
  name: 'Mi salsa rara',
  source: 'custom',
  serving_g: 100,
  kcal: 50,
  protein_g: 1,
  carbs_g: 5,
  fat_g: 2,
};

const ALL_ROWS: FoodRow[] = [...SEED_FOODS, OTHER_USER_FOOD, OWN_FOOD];

describe('seed', () => {
  test('la semilla son los 14 alimentos del plan v3.1, sin inventar ninguno', () => {
    expect(SEED_FOODS).toHaveLength(14);
    const names = SEED_FOODS.map((f) => f.name);
    expect(names).toContain('Pechuga de pollo cocida');
    expect(names).toContain('Huevo entero');
    expect(names).toContain('Tortilla de maíz');
    expect(names).toContain('Frijoles cocidos');
    expect(names).toContain('Arroz blanco cocido');
    expect(names).toContain('Atún en agua drenado');
    expect(names).toContain('Bistec magro cocido');
    expect(names).toContain('Aceite vegetal');
    // Todos son de la biblioteca compartida (user_id null, source seed).
    expect(SEED_FOODS.every((f) => f.user_id === null)).toBe(true);
    expect(SEED_FOODS.every((f) => f.source === 'seed')).toBe(true);
  });

  test('la pechuga semilla tiene los valores exactos del plan', () => {
    const chicken = SEED_FOODS.find((f) => f.name === 'Pechuga de pollo cocida');
    expect(chicken).toEqual({
      user_id: null,
      name: 'Pechuga de pollo cocida',
      source: 'seed',
      serving_g: 100,
      kcal: 156.4,
      protein_g: 31,
      carbs_g: 0,
      fat_g: 3.6,
    });
  });
});

describe('searchFoods (plan T5, paso 1a)', () => {
  test("buscar 'pollo' devuelve la pechuga semilla 'Pechuga de pollo cocida'", () => {
    const found = searchFoods(SEED_FOODS, { q: 'pollo' });
    expect(found[0].name).toBe('Pechuga de pollo cocida');
  });

  test('la búsqueda ignora mayúsculas y tildes', () => {
    const found = searchFoods(SEED_FOODS, { q: 'POLLO' });
    expect(found.map((f) => f.name)).toContain('Pechuga de pollo cocida');
    // 'atun' sin tilde encuentra 'Atún en agua drenado'.
    const tuna = searchFoods(SEED_FOODS, { q: 'atun' });
    expect(tuna.map((f) => f.name)).toContain('Atún en agua drenado');
  });

  test('sin query devuelve toda la base visible', () => {
    expect(searchFoods(SEED_FOODS, {})).toHaveLength(14);
  });

  test('query sin coincidencias devuelve lista vacía (crear propio)', () => {
    expect(searchFoods(SEED_FOODS, { q: 'quinoa xyz' })).toEqual([]);
  });
});

describe('visibilidad: un alimento propio no lo ve otro usuario', () => {
  test('otro usuario no ve el alimento propio de Manuel, solo el suyo', () => {
    const visible = visibleFoods(ALL_ROWS, 'usuario-otro');
    expect(visible).toHaveLength(15);
    expect(
      visible.filter((f) => f.id === '00000000-0000-4000-8000-0000000000b2'),
    ).toEqual([]);
    expect(
      visible.filter((f) => f.id === '00000000-0000-4000-8000-0000000000b1'),
    ).toHaveLength(1);
  });

  test('Manuel sí ve su propio alimento además de la semilla', () => {
    const visible = visibleFoods(ALL_ROWS, 'usuario-manuel');
    expect(visible).toHaveLength(15);
    expect(visible.filter((f) => f.name === 'Mi salsa rara')).toHaveLength(1);
  });

  test('la búsqueda respeta la visibilidad', () => {
    const other = searchFoods(ALL_ROWS, { q: 'rara', userId: 'usuario-otro' });
    expect(other).toHaveLength(1);
    expect(other[0].id).toBe('00000000-0000-4000-8000-0000000000b1');
    const own = searchFoods(ALL_ROWS, { q: 'rara', userId: 'usuario-manuel' });
    expect(own).toHaveLength(1);
    expect(own[0].id).toBe('00000000-0000-4000-8000-0000000000b2');
  });
});

describe('scaleFoodMacros: la porción recalcula macros antes de guardar', () => {
  test('2 porciones de pechuga duplican los macros', () => {
    const chicken = SEED_FOODS.find((f) => f.name === 'Pechuga de pollo cocida')!;
    const scaled = scaleFoodMacros(chicken, 2);
    expect(scaled.kcal).toBeCloseTo(312.8);
    expect(scaled.proteinG).toBeCloseTo(62);
    expect(scaled.carbsG).toBeCloseTo(0);
    expect(scaled.fatG).toBeCloseTo(7.2);
  });

  test('media porción de arroz recalcula a la mitad', () => {
    const rice = SEED_FOODS.find((f) => f.name === 'Arroz blanco cocido')!;
    const scaled = scaleFoodMacros(rice, 0.5);
    expect(scaled.kcal).toBeCloseTo(62.35);
    expect(scaled.proteinG).toBeCloseTo(1.25);
  });

  test('1 porción no cambia los valores', () => {
    const egg = SEED_FOODS.find((f) => f.name === 'Huevo entero')!;
    const scaled = scaleFoodMacros(egg, 1);
    expect(scaled.kcal).toBeCloseTo(71);
    expect(scaled.proteinG).toBeCloseTo(6);
  });
});

describe('objetivos por defecto (plan T5, pasos 1b y 1c)', () => {
  test('objetivos por defecto son 2600/200/270/80', () => {
    expect(defaultTargetFor('default')).toEqual({
      kcal: 2600,
      proteinG: 200,
      carbsG: 270,
      fatG: 80,
    });
  });

  test('objetivo de entreno es 2600/200/270/80', () => {
    expect(defaultTargetFor('training')).toEqual({
      kcal: 2600,
      proteinG: 200,
      carbsG: 270,
      fatG: 80,
    });
  });

  test('objetivo de descanso es 2335/200/215/75', () => {
    expect(defaultTargetFor('rest')).toEqual({
      kcal: 2335,
      proteinG: 200,
      carbsG: 215,
      fatG: 75,
    });
  });
});

describe('store de objetivos con cliente de datos falso', () => {
  /** Cliente falso: registra llamadas y devuelve filas configuradas. */
  function fakeClient(opts: {
    selectRows?: unknown[];
    singleRow?: unknown;
    userId?: string | null;
  }) {
    const calls: string[] = [];
    const query: Record<string, unknown> = {
      select: () => {
        calls.push('select');
        return query;
      },
      or: () => {
        calls.push('or');
        return query;
      },
      is: (column: string) => {
        calls.push(`is:${column}`);
        return query;
      },
      order: () => {
        calls.push('order');
        return query;
      },
      eq: () => {
        calls.push('eq');
        return query;
      },
      insert: (row: unknown) => {
        calls.push('insert');
        void row;
        return query;
      },
      upsert: (row: unknown) => {
        calls.push('upsert');
        void row;
        return query;
      },
      single: async () => ({
        data: (opts.singleRow ?? null) as unknown,
        error: null,
      }),
      then: (resolve: (v: { data: unknown[]; error: null }) => void) =>
        resolve({ data: opts.selectRows ?? [], error: null }),
    };
    const client = {
      from: (table: string) => {
        calls.push(`from:${table}`);
        return query;
      },
      auth: {
        getUser: async () => ({
          data: { user: opts.userId ? { id: opts.userId } : null },
          error: null,
        }),
      },
    };
    return { calls, client: client as unknown as FoodStoreClient };
  }

  test("getTarget('default') sin fila en BD devuelve el objetivo por defecto", async () => {
    const fake = fakeClient({ selectRows: [] });
    const target = await getTarget(fake.client, 'usuario-manuel', 'default');
    expect(fake.calls).toContain('from:nutrition_targets');
    expect(target).toEqual({ kcal: 2600, proteinG: 200, carbsG: 270, fatG: 80 });
  });

  test("getTarget('rest') sin fila en BD devuelve 2335/200/215/75", async () => {
    const fake = fakeClient({ selectRows: [] });
    const target = await getTarget(fake.client, 'usuario-manuel', 'rest');
    expect(target).toEqual({ kcal: 2335, proteinG: 200, carbsG: 215, fatG: 75 });
  });

  test('getTarget devuelve la fila guardada cuando existe (no el defecto)', async () => {
    const fake = fakeClient({
      selectRows: [
        {
          applies_to: 'default',
          kcal: 2500,
          protein_g: 190,
          carbs_g: 260,
          fat_g: 75,
          adaptive: false,
        },
      ],
    });
    const target = await getTarget(fake.client, 'usuario-manuel', 'default');
    expect(target).toEqual({ kcal: 2500, proteinG: 190, carbsG: 260, fatG: 75 });
  });

  test('getTargets devuelve los tres tipos de día con sus valores', async () => {
    const fake = fakeClient({ selectRows: [] });
    const targets = await getTargets(fake.client, 'usuario-manuel');
    expect(targets).toEqual({
      default: { kcal: 2600, proteinG: 200, carbsG: 270, fatG: 80 },
      training: { kcal: 2600, proteinG: 200, carbsG: 270, fatG: 80 },
      rest: { kcal: 2335, proteinG: 200, carbsG: 215, fatG: 75 },
    });
  });

  test('upsertTarget guarda con user_id y applies_to (índice único por usuario y tipo)', async () => {
    // Fila tal como la devuelve la base: snake_case, no camelCase.
    const saved = {
      applies_to: 'rest',
      kcal: 2335,
      protein_g: 200,
      carbs_g: 215,
      fat_g: 75,
    };
    const fake = fakeClient({ singleRow: saved });
    const target = await upsertTarget(fake.client, 'usuario-manuel', {
      appliesTo: 'rest',
      kcal: 2335,
      proteinG: 200,
      carbsG: 215,
      fatG: 75,
    });
    expect(fake.calls).toContain('from:nutrition_targets');
    expect(fake.calls).toContain('upsert');
    expect(target).toEqual({
      kcal: 2335,
      proteinG: 200,
      carbsG: 215,
      fatG: 75,
    });
  });

  test('listFoods pide la tabla foods y devuelve las filas', async () => {
    const fake = fakeClient({ selectRows: SEED_FOODS });
    const rows = await listFoods(fake.client, 'usuario-manuel');
    // Sin los que borró.
    expect(fake.calls).toContain('is:hidden_at');
    expect(fake.calls).toContain('from:foods');
    expect(rows).toHaveLength(14);
    expect(rows[0].name).toBe('Huevo entero');
  });

  test('createFood inserta con user_id del usuario autenticado', async () => {
    const fake = fakeClient({ singleRow: OWN_FOOD });
    const created = await createFood(fake.client, 'usuario-manuel', {
      name: 'Mi salsa rara',
      serving_g: 100,
      kcal: 50,
      protein_g: 1,
      carbs_g: 5,
      fat_g: 2,
    });
    expect(fake.calls).toContain('from:foods');
    expect(fake.calls).toContain('insert');
    expect(created.user_id).toBe('usuario-manuel');
  });
});

describe('validación zod en el borde', () => {
  test('crear alimento propio válido', () => {
    expect(
      foodCreateSchema.safeParse({
        name: 'Mi salsa rara',
        serving_g: 100,
        kcal: 50,
        protein_g: 1,
        carbs_g: 5,
        fat_g: 2,
      }).success,
    ).toBe(true);
  });

  test('crear alimento propio inválido: porción 0 o kcal negativa', () => {
    expect(
      foodCreateSchema.safeParse({
        name: 'Salsa',
        serving_g: 0,
        kcal: 50,
        protein_g: 1,
        carbs_g: 5,
        fat_g: 2,
      }).success,
    ).toBe(false);
    expect(
      foodCreateSchema.safeParse({
        name: 'Salsa',
        serving_g: 100,
        kcal: -1,
        protein_g: 1,
        carbs_g: 5,
        fat_g: 2,
      }).success,
    ).toBe(false);
  });

  test('objetivo: kcal fuera de 500–10000 se rechaza', () => {
    expect(
      targetUpsertSchema.safeParse({
        appliesTo: 'default',
        kcal: 400,
        proteinG: 200,
        carbsG: 270,
        fatG: 80,
      }).success,
    ).toBe(false);
    expect(
      targetUpsertSchema.safeParse({
        appliesTo: 'rest',
        kcal: 2335,
        proteinG: 200,
        carbsG: 215,
        fatG: 75,
      }).success,
    ).toBe(true);
  });

  test('query: q opcional y con límite', () => {
    expect(foodQuerySchema.safeParse({ q: 'pollo' }).success).toBe(true);
    expect(foodQuerySchema.safeParse({}).success).toBe(true);
    expect(foodQuerySchema.safeParse({ q: 'x'.repeat(101) }).success).toBe(false);
  });
});

describe('FoodSearch (S15)', () => {
  // La elección de porción vive en FoodPortion, que FoodSearch abre.
  const src = () =>
    ['FoodSearch.tsx', 'FoodPortion.tsx']
      .map((file) => fs.readFileSync(path.join(ROOT, 'components', file), 'utf8'))
      .join('\n');

  test('tiene buscador, porción con recálculo, recientes/favoritos y crear propio', () => {
    expect(src()).toContain('Buscar alimento');
    expect(src()).toContain('No encontrado');
    expect(src()).toContain('Crear alimento propio');
    expect(src()).toContain('Recientes');
    expect(src()).toContain('Favoritos');
    expect(src()).toContain('Porciones');
  });

  test('usa solo clases de tokens, sin hex crudo', () => {
    expect(src()).not.toMatch(/#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})\b/);
    expect(src()).toContain('bg-surface');
    expect(src()).toContain('text-muted');
  });

  test('muestra macros por porción al ajustar la porción', () => {
    expect(src()).toContain('scaleFoodMacros');
  });
});

describe('rutas sin entorno de Neon', () => {
  test('GET /api/foods sin entorno: 500 server_error genérico', async () => {
    const { GET } = await import('../app/api/foods/route');
    const res = await GET(new Request('http://localhost/api/foods?q=pollo'));
    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({ error: 'server_error' });
  });

  test('POST /api/foods con body inválido: 400 invalid_input antes de tocar la base', async () => {
    const { POST } = await import('../app/api/foods/route');
    const res = await POST(
      new Request('http://localhost/api/foods', {
        method: 'POST',
        body: JSON.stringify({ name: '   ' }),
      }),
    );
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: 'invalid_input' });
  });

  test('POST /api/foods con body válido sin entorno: 500 server_error genérico', async () => {
    const { POST } = await import('../app/api/foods/route');
    const res = await POST(
      new Request('http://localhost/api/foods', {
        method: 'POST',
        body: JSON.stringify({
          name: 'Mi salsa rara',
          serving_g: 100,
          kcal: 50,
          protein_g: 1,
          carbs_g: 5,
          fat_g: 2,
        }),
      }),
    );
    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({ error: 'server_error' });
  });

  test('GET /api/nutrition/targets sin entorno: 500 server_error genérico', async () => {
    const { GET } = await import('../app/api/nutrition/targets/route');
    const res = await GET(
      new Request('http://localhost/api/nutrition/targets?applies_to=default'),
    );
    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({ error: 'server_error' });
  });

  test('PUT /api/nutrition/targets con body inválido: 400 invalid_input', async () => {
    const { PUT } = await import('../app/api/nutrition/targets/route');
    const res = await PUT(
      new Request('http://localhost/api/nutrition/targets', {
        method: 'PUT',
        body: JSON.stringify({ appliesTo: 'default', kcal: 100 }),
      }),
    );
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: 'invalid_input' });
  });

  test('PUT /api/nutrition/targets con body válido sin entorno: 500 server_error genérico', async () => {
    const { PUT } = await import('../app/api/nutrition/targets/route');
    const res = await PUT(
      new Request('http://localhost/api/nutrition/targets', {
        method: 'PUT',
        body: JSON.stringify({
          appliesTo: 'rest',
          kcal: 2335,
          proteinG: 200,
          carbsG: 215,
          fatG: 75,
        }),
      }),
    );
    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({ error: 'server_error' });
  });
});
