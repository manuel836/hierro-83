/**
 * Tests de plantillas y carpetas (T2, S12).
 *
 * TDD: estos tests se escribieron antes que la implementación.
 * El store usa un cliente de datos falso en memoria (patrón T1):
 * las filas visibles las impone RLS en la base de datos
 * (user_id propio); el filtro en memoria solo ordena y recorta,
 * nunca amplía lo que RLS permite.
 */
import { describe, expect, test } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { SEED_EXERCISES } from '../lib/exercises/seed-exercises';
import type { ExerciseRow } from '../lib/exercises/search';
import { SEED_TEMPLATES } from '../lib/templates/seed-templates';
import {
  templateSummary,
  formatTemplateExercise,
  exerciseCountText,
} from '../lib/templates/summary';
import {
  templateCreateSchema,
  templateQuerySchema,
} from '../lib/validation/template';
import {
  createTemplate,
  deleteTemplate,
  duplicateTemplate,
  filterTemplates,
  getTemplateDetail,
  listTemplates,
  type TemplateStoreClient,
} from '../lib/templates/store';
import type { TemplateRow } from '../lib/templates/types';

const ROOT = path.resolve(__dirname, '..');

const MANUEL_ID = 'usuario-manuel';
const OTHER_ID = 'usuario-otro';

/** Filas de ejercicios con ids uuid estables, desde la semilla de T1. */
const EXERCISE_ROWS: ExerciseRow[] = SEED_EXERCISES.map((e, i) => ({
  id: `00000000-0000-4000-8000-0000000000${i.toString(16).padStart(2, '0')}`,
  ...e,
}));
const SQUAT_ID = EXERCISE_ROWS[0].id!; // Sentadilla trasera con barra
const PRESS_ID = EXERCISE_ROWS[1].id!; // Press de banca
const HIP_ID = EXERCISE_ROWS[11].id!; // Hip thrust

type Row = Record<string, unknown>;

/**
 * Cliente de datos falso en memoria: soporta select/insert/delete
 * con eq/in/order/single y es thenable (await ejecuta la consulta).
 */
function fakeDb(
  seed: Record<string, Row[]>,
  userId: string | null,
) {
  const tables: Record<string, Row[]> = {};
  for (const [key, rows] of Object.entries(seed)) {
    tables[key] = rows.map((r) => ({ ...r }));
  }
  let counter = 0;
  const nextId = () => `fake-id-${++counter}`;

  const query = (table: string) => {
    let op: 'select' | 'insert' | 'delete' = 'select';
    let insertRows: Row[] = [];
    const filters: Array<(r: Row) => boolean> = [];
    let orderCol: string | null = null;
    let orderAsc = true;

    async function run(): Promise<{ data: Row[]; error: null }> {
      const rows = tables[table] ?? (tables[table] = []);
      if (op === 'insert') {
        const inserted = insertRows.map((r) => ({ id: nextId(), ...r }));
        rows.push(...inserted);
        return { data: inserted, error: null };
      }
      let out = rows.filter((r) => filters.every((f) => f(r)));
      if (orderCol) {
        const col = orderCol;
        out = [...out].sort((a, b) => {
          const cmp = String(a[col] ?? '').localeCompare(
            String(b[col] ?? ''),
            'es',
          );
          return orderAsc ? cmp : -cmp;
        });
      }
      if (op === 'delete') {
        tables[table] = rows.filter((r) => !filters.every((f) => f(r)));
      }
      return { data: out, error: null };
    }

    const api: Record<string, unknown> = {
      select: () => api,
      insert: (rows: Row | Row[]) => {
        op = 'insert';
        insertRows = Array.isArray(rows) ? rows : [rows];
        return api;
      },
      delete: () => {
        op = 'delete';
        return api;
      },
      eq: (col: string, val: unknown) => {
        filters.push((r) => r[col] === val);
        return api;
      },
      in: (col: string, vals: unknown[]) => {
        filters.push((r) => vals.includes(r[col]));
        return api;
      },
      order: (col: string, opts?: { ascending?: boolean }) => {
        orderCol = col;
        orderAsc = opts?.ascending !== false;
        return api;
      },
      single: async () => {
        const res = await run();
        if (!res.data || res.data.length === 0) {
          return { data: null, error: { message: 'not_found' } };
        }
        return { data: res.data[0], error: null };
      },
      then: (
        resolve: (v: { data: Row[]; error: null }) => void,
        reject?: (e: unknown) => void,
      ) => run().then(resolve, reject),
    };
    return api;
  };

  const client = {
    from: (table: string) => query(table),
    auth: {
      getUser: async () => ({
        data: { user: userId ? { id: userId } : null },
        error: null,
      }),
    },
  };
  return {
    client: client as unknown as TemplateStoreClient,
    tables,
  };
}

/** Base falsa: ejercicios semilla + una plantilla de otro usuario. */
function seedDb() {
  return {
    exercises: EXERCISE_ROWS as unknown as Row[],
    workout_templates: [
      {
        id: 'tpl-otro',
        user_id: OTHER_ID,
        folder: 'Powerlifting',
        name: 'Día de otro',
      },
    ] as Row[],
    template_exercises: [] as Row[],
  };
}

const THREE_EXERCISES = [
  {
    exercise_id: SQUAT_ID,
    position: 0,
    target_sets: 4,
    target_rep_min: 3,
    target_rep_max: 6,
    target_rir: 2,
    target_rest_s: 240,
  },
  {
    exercise_id: PRESS_ID,
    position: 1,
    target_sets: 4,
    target_rep_min: 3,
    target_rep_max: 6,
    target_rir: 2,
    target_rest_s: 240,
  },
  {
    exercise_id: HIP_ID,
    position: 2,
    target_sets: 3,
    target_rep_min: 8,
    target_rep_max: 12,
    target_rir: 2,
    target_rest_s: 120,
  },
];

describe('seed de plantillas', () => {
  test('son las 3 plantillas del plan, en la carpeta Powerlifting', () => {
    expect(SEED_TEMPLATES).toHaveLength(3);
    expect(SEED_TEMPLATES.map((t) => t.name)).toEqual([
      'Día A — Sentadilla',
      'Día B — Banca',
      'Día C — Peso muerto',
    ]);
    expect(SEED_TEMPLATES.every((t) => t.folder === 'Powerlifting')).toBe(
      true,
    );
    expect(SEED_TEMPLATES.every((t) => t.exercises.length === 3)).toBe(true);
  });

  test('todos los ejercicios de la semilla existen en la biblioteca de T1', () => {
    const names = new Set(SEED_EXERCISES.map((e) => e.name));
    for (const t of SEED_TEMPLATES) {
      for (const ex of t.exercises) {
        expect(
          names.has(ex.exerciseName),
          `${t.name} usa ${ex.exerciseName}, que no está en la semilla`,
        ).toBe(true);
      }
    }
  });

  test('Día A empieza con sentadilla 4 × 3–6, RIR 2, descanso 240 s', () => {
    const dayA = SEED_TEMPLATES[0];
    expect(dayA.exercises[0]).toEqual({
      exerciseName: 'Sentadilla trasera con barra',
      position: 0,
      target_sets: 4,
      target_rep_min: 3,
      target_rep_max: 6,
      target_rir: 2,
      target_rest_s: 240,
    });
  });
});

describe('crear plantilla con 3 ejercicios y duplicarla (plan T2, paso 1a)', () => {
  test('crear plantilla y duplicarla: la copia contiene "copia" y tiene 3 ejercicios', async () => {
    const fake = fakeDb(seedDb(), MANUEL_ID);
    const created = await createTemplate(fake.client, MANUEL_ID, {
      name: 'Día A — Sentadilla',
      folder: 'Powerlifting',
      exercises: THREE_EXERCISES,
    });
    expect(created.name).toBe('Día A — Sentadilla');
    expect(created.folder).toBe('Powerlifting');
    expect(created.exercises).toHaveLength(3);
    expect(created.exercises.map((e) => e.position)).toEqual([0, 1, 2]);

    const copy = await duplicateTemplate(fake.client, MANUEL_ID, created.id!);
    expect(copy.name).toContain('copia');
    expect(copy.id).not.toBe(created.id);
    expect(copy.exercises).toHaveLength(3);
    // Los objetivos se conservan en la copia.
    expect(copy.exercises[0]).toMatchObject({
      exercise_id: SQUAT_ID,
      position: 0,
      target_sets: 4,
      target_rep_min: 3,
      target_rep_max: 6,
      target_rir: 2,
      target_rest_s: 240,
    });
    expect(copy.exercises[2]).toMatchObject({
      exercise_id: HIP_ID,
      position: 2,
      target_sets: 3,
      target_rep_min: 8,
      target_rep_max: 12,
    });
    // La original sigue intacta.
    const original = await getTemplateDetail(
      fake.client,
      MANUEL_ID,
      created.id!,
    );
    expect(original.exercises).toHaveLength(3);
    expect(original.name).toBe('Día A — Sentadilla');
  });

  test('duplicar una plantilla inexistente o de otro usuario da error', async () => {
    const fake = fakeDb(seedDb(), MANUEL_ID);
    await expect(
      duplicateTemplate(fake.client, MANUEL_ID, 'no-existe'),
    ).rejects.toThrow('template_not_found');
    await expect(
      duplicateTemplate(fake.client, MANUEL_ID, 'tpl-otro'),
    ).rejects.toThrow('template_not_found');
  });

  test('el detalle resuelve los nombres de los ejercicios', async () => {
    const fake = fakeDb(seedDb(), MANUEL_ID);
    const created = await createTemplate(fake.client, MANUEL_ID, {
      name: 'Día A — Sentadilla',
      folder: 'Powerlifting',
      exercises: THREE_EXERCISES,
    });
    const detail = await getTemplateDetail(
      fake.client,
      MANUEL_ID,
      created.id!,
    );
    expect(detail.exercises.map((e) => e.exercise_name)).toEqual([
      'Sentadilla trasera con barra',
      'Press de banca',
      'Hip thrust',
    ]);
  });
});

describe('listar: solo las plantillas propias', () => {
  test('otro usuario no ve las plantillas de Manuel y viceversa', async () => {
    const fake = fakeDb(seedDb(), MANUEL_ID);
    await createTemplate(fake.client, MANUEL_ID, {
      name: 'Día A — Sentadilla',
      folder: 'Powerlifting',
      exercises: THREE_EXERCISES,
    });
    const mine = await listTemplates(fake.client, MANUEL_ID);
    expect(mine.map((t) => t.name)).toEqual(['Día A — Sentadilla']);
    // La tarjeta de /entreno los necesita: sin ellos la página se rompe.
    expect(mine[0].exercises).toHaveLength(THREE_EXERCISES.length);
    const other = await listTemplates(fake.client, OTHER_ID);
    expect(other.map((t) => t.name)).toEqual(['Día de otro']);
  });
});

describe('filtrar por carpeta y búsqueda', () => {
  const rows: TemplateRow[] = [
    { id: 't1', user_id: MANUEL_ID, folder: 'Powerlifting', name: 'Día A — Sentadilla' },
    { id: 't2', user_id: MANUEL_ID, folder: 'Powerlifting', name: 'Día B — Banca' },
    { id: 't3', user_id: MANUEL_ID, folder: 'Hipertrofia', name: 'Día de brazos' },
  ];

  test('por carpeta Powerlifting devuelve 2 de 3', () => {
    expect(filterTemplates(rows, { folder: 'Powerlifting' })).toHaveLength(2);
  });

  test('por texto "banca" devuelve solo Día B', () => {
    const found = filterTemplates(rows, { q: 'banca' });
    expect(found.map((t) => t.name)).toEqual(['Día B — Banca']);
  });

  test('sin filtros devuelve todas', () => {
    expect(filterTemplates(rows, {})).toHaveLength(3);
  });
});

describe('plantilla sin ejercicios muestra empty, no error (plan T2, paso 1b)', () => {
  test('templateSummary de una plantilla vacía contiene "Sin ejercicios"', () => {
    const text = templateSummary({
      id: 'tpl-vacio',
      user_id: MANUEL_ID,
      name: 'Día vacío',
      folder: 'Powerlifting',
      exercises: [],
    });
    expect(text).toContain('Sin ejercicios');
    expect(text).toContain('Día vacío');
  });

  test('exerciseCountText: 0, 1 y 3', () => {
    expect(exerciseCountText(0)).toBe('Sin ejercicios');
    expect(exerciseCountText(1)).toBe('1 ejercicio');
    expect(exerciseCountText(3)).toBe('3 ejercicios');
  });

  test('templateSummary con ejercicios lista nombres y objetivos', () => {
    const text = templateSummary({
      id: 'tpl-a',
      user_id: MANUEL_ID,
      name: 'Día A — Sentadilla',
      folder: 'Powerlifting',
      exercises: [
        {
          exercise_id: SQUAT_ID,
          exercise_name: 'Sentadilla trasera con barra',
          position: 0,
          target_sets: 4,
          target_rep_min: 3,
          target_rep_max: 6,
          target_rir: 2,
          target_rest_s: 240,
        },
      ],
    });
    expect(text).toContain('1 ejercicio');
    expect(text).toContain('Sentadilla trasera con barra');
    expect(text).toContain('4 × 3–6');
    expect(text).toContain('RIR 2');
  });

  test('formatTemplateExercise sin objetivos solo muestra el nombre', () => {
    expect(
      formatTemplateExercise({
        exercise_id: SQUAT_ID,
        exercise_name: 'Sentadilla trasera con barra',
        position: 0,
      }),
    ).toBe('Sentadilla trasera con barra');
  });
});

describe('borrar con confirmación (el borrado lo hace el store; la UI pide confirmar)', () => {
  test('borrar elimina la plantilla y sus ejercicios', async () => {
    const fake = fakeDb(seedDb(), MANUEL_ID);
    const created = await createTemplate(fake.client, MANUEL_ID, {
      name: 'Día A — Sentadilla',
      folder: 'Powerlifting',
      exercises: THREE_EXERCISES,
    });
    await deleteTemplate(fake.client, MANUEL_ID, created.id!);
    expect(await listTemplates(fake.client, MANUEL_ID)).toEqual([]);
    expect(fake.tables.template_exercises).toHaveLength(0);
    await expect(
      getTemplateDetail(fake.client, MANUEL_ID, created.id!),
    ).rejects.toThrow('template_not_found');
  });

  test('borrar una plantilla de otro usuario o inexistente da error', async () => {
    const fake = fakeDb(seedDb(), MANUEL_ID);
    await expect(
      deleteTemplate(fake.client, MANUEL_ID, 'tpl-otro'),
    ).rejects.toThrow('template_not_found');
    await expect(
      deleteTemplate(fake.client, MANUEL_ID, 'no-existe'),
    ).rejects.toThrow('template_not_found');
    // La plantilla del otro sigue ahí.
    expect(await listTemplates(fake.client, OTHER_ID)).toHaveLength(1);
  });
});

describe('validación zod en el borde', () => {
  test('crear válida: nombre, carpeta y 3 ejercicios con objetivos', () => {
    expect(
      templateCreateSchema.safeParse({
        name: 'Día A — Sentadilla',
        folder: 'Powerlifting',
        exercises: THREE_EXERCISES,
      }).success,
    ).toBe(true);
    // Carpeta opcional y plantilla vacía permitida (estado empty, no error).
    expect(
      templateCreateSchema.safeParse({
        name: 'Día vacío',
        exercises: [],
      }).success,
    ).toBe(true);
  });

  test('crear inválida: nombre vacío, rep_min > rep_max, sets 0, RIR 11', () => {
    expect(
      templateCreateSchema.safeParse({
        name: '   ',
        folder: 'Powerlifting',
        exercises: [],
      }).success,
    ).toBe(false);
    expect(
      templateCreateSchema.safeParse({
        name: 'Día A',
        folder: 'Powerlifting',
        exercises: [
          {
            exercise_id: SQUAT_ID,
            position: 0,
            target_sets: 4,
            target_rep_min: 6,
            target_rep_max: 3,
          },
        ],
      }).success,
    ).toBe(false);
    expect(
      templateCreateSchema.safeParse({
        name: 'Día A',
        folder: 'Powerlifting',
        exercises: [
          { exercise_id: SQUAT_ID, position: 0, target_sets: 0 },
        ],
      }).success,
    ).toBe(false);
    expect(
      templateCreateSchema.safeParse({
        name: 'Día A',
        folder: 'Powerlifting',
        exercises: [
          { exercise_id: SQUAT_ID, position: 0, target_rir: 11 },
        ],
      }).success,
    ).toBe(false);
    expect(
      templateCreateSchema.safeParse({
        name: 'Día A',
        folder: 'x'.repeat(51),
        exercises: [],
      }).success,
    ).toBe(false);
  });

  test('query: folder y q opcionales y con límite', () => {
    expect(templateQuerySchema.safeParse({}).success).toBe(true);
    expect(
      templateQuerySchema.safeParse({ folder: 'Powerlifting', q: 'banca' })
        .success,
    ).toBe(true);
    expect(
      templateQuerySchema.safeParse({ q: 'x'.repeat(101) }).success,
    ).toBe(false);
  });
});

describe('TemplateCard (S12)', () => {
  const src = () =>
    fs.readFileSync(path.join(ROOT, 'components', 'TemplateCard.tsx'), 'utf8');

  test('muestra nombre, nº de ejercicios o "Sin ejercicios", duplicar y borrar con confirmación', () => {
    expect(src()).toContain('Sin ejercicios');
    expect(src()).toContain('Duplicar');
    expect(src()).toContain('Borrar');
    expect(src()).toContain('Confirmar borrado');
    expect(src()).toContain('Cancelar');
  });

  test('usa solo clases de tokens, sin hex crudo', () => {
    expect(src()).not.toMatch(/#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})\b/);
    expect(src()).toContain('bg-surface');
    expect(src()).toContain('text-muted');
  });
});

describe('página de entreno (S12)', () => {
  const src = () =>
    fs.readFileSync(
      path.join(ROOT, 'app', '(tabs)', 'entreno', 'page.tsx'),
      'utf8',
    );

  test('lista plantillas con TemplateCard y estado vacío', () => {
    expect(src()).toContain('Entreno');
    expect(src()).toContain('Sin rutinas aún');
    expect(src()).toContain('TemplateCard');
  });
});

describe('rutas /api/templates sin entorno de Neon', () => {
  // No hay .env.local ni vars en el entorno: getServerClient tira
  // y la ruta debe devolver el error genérico, sin exponer el detalle.
  test('GET sin entorno: 500 server_error genérico', async () => {
    const { GET } = await import('../app/api/templates/route');
    const res = await GET(
      new Request('http://localhost/api/templates'),
    );
    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({ error: 'server_error' });
  });

  test('POST con body inválido: 400 invalid_input antes de tocar la base', async () => {
    const { POST } = await import('../app/api/templates/route');
    const res = await POST(
      new Request('http://localhost/api/templates', {
        method: 'POST',
        body: JSON.stringify({ name: '   ', exercises: [] }),
      }),
    );
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: 'invalid_input' });
  });

  test('POST con body válido sin entorno: 500 server_error genérico', async () => {
    const { POST } = await import('../app/api/templates/route');
    const res = await POST(
      new Request('http://localhost/api/templates', {
        method: 'POST',
        body: JSON.stringify({
          name: 'Día A — Sentadilla',
          folder: 'Powerlifting',
          exercises: THREE_EXERCISES,
        }),
      }),
    );
    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({ error: 'server_error' });
  });

  test('POST duplicate con id no-uuid: 400 invalid_input', async () => {
    const { POST } = await import(
      '../app/api/templates/[id]/duplicate/route'
    );
    const res = await POST(
      new Request('http://localhost/api/templates/no-existe/duplicate', {
        method: 'POST',
      }),
      { params: Promise.resolve({ id: 'no-existe' }) },
    );
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: 'invalid_input' });
  });

  test('POST duplicate con uuid sin entorno: 500 server_error genérico', async () => {
    const { POST } = await import(
      '../app/api/templates/[id]/duplicate/route'
    );
    const res = await POST(
      new Request(
        'http://localhost/api/templates/00000000-0000-4000-8000-000000000001/duplicate',
        { method: 'POST' },
      ),
      { params: Promise.resolve({ id: '00000000-0000-4000-8000-000000000001' }) },
    );
    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({ error: 'server_error' });
  });

  test('DELETE con id no-uuid: 400 invalid_input; con uuid sin entorno: 500', async () => {
    const { DELETE } = await import('../app/api/templates/[id]/route');
    const bad = await DELETE(
      new Request('http://localhost/api/templates/no-existe', {
        method: 'DELETE',
      }),
      { params: Promise.resolve({ id: 'no-existe' }) },
    );
    expect(bad.status).toBe(400);
    expect(await bad.json()).toEqual({ error: 'invalid_input' });

    const ok = await DELETE(
      new Request(
        'http://localhost/api/templates/00000000-0000-4000-8000-000000000001',
        { method: 'DELETE' },
      ),
      { params: Promise.resolve({ id: '00000000-0000-4000-8000-000000000001' }) },
    );
    expect(ok.status).toBe(500);
    expect(await ok.json()).toEqual({ error: 'server_error' });
  });
});
