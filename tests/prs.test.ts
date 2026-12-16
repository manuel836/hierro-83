/**
 * Tests de PRs, 1RM estimado Brzycki y resumen de sesión (T4, F03).
 *
 * TDD: estos tests se escribieron antes que la implementación.
 * El store usa un cliente Supabase falso en memoria (patrón
 * T1/T2/T3): la visibilidad la impone RLS en la base de datos
 * (user_id propio); el PR es un hecho de la BD (tabla
 * personal_records, un único mejor por usuario/ejercicio/rango),
 * no de la pantalla. El falso asigna `created_at` secuenciales
 * en cada insert para que el orden sea determinista.
 */
import { describe, expect, test } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { SEED_EXERCISES } from '../lib/exercises/seed-exercises';
import type { ExerciseRow } from '../lib/exercises/search';
import {
  estimateOneRepMax,
  repRangeOf,
  benchPressDisclaimer,
  isBenchPressName,
} from '../lib/prs/brzycki';
import {
  getPrs,
  recomputePrs,
  type PrsStoreClient,
} from '../lib/prs/recompute';
import { prBarWidth, sortPrsByRange } from '../lib/prs/chart';
import { SEED_TEMPLATES } from '../lib/templates/seed-templates';
import {
  saveSet,
  startSession,
  type SessionStoreClient,
} from '../lib/sessions/store';

const ROOT = path.resolve(__dirname, '..');

const MANUEL_ID = '11111111-1111-4111-8111-111111111111';
const OTHER_ID = '22222222-2222-4222-8222-222222222222';

/** Ids uuid estables para ejercicios y plantilla, desde la semilla. */
const EXERCISE_ROWS: ExerciseRow[] = SEED_EXERCISES.map((e, i) => ({
  id: `00000000-0000-4000-8000-0000000000${i.toString(16).padStart(2, '0')}`,
  ...e,
}));
const SQUAT_ID = EXERCISE_ROWS[0].id!; // Sentadilla trasera con barra
const PRESS_ID = EXERCISE_ROWS[1].id!; // Press de banca
const TEMPLATE_ID = '33333333-3333-4333-8333-333333333333';

const CLIENT_1 = '00000000-0000-4000-8000-0000000000c1';
const CLIENT_2 = '00000000-0000-4000-8000-0000000000c2';
const CLIENT_3 = '00000000-0000-4000-8000-0000000000c3';
const CLIENT_4 = '00000000-0000-4000-8000-0000000000c4';
const CLIENT_5 = '00000000-0000-4000-8000-0000000000c5';
const CLIENT_6 = '00000000-0000-4000-8000-0000000000c6';
const CLIENT_7 = '00000000-0000-4000-8000-0000000000c7';
const CLIENT_8 = '00000000-0000-4000-8000-0000000000c8';
const CLIENT_9 = '00000000-0000-4000-8000-0000000000c9';
const CLIENT_A = '00000000-0000-4000-8000-0000000000ca';
const CLIENT_B = '00000000-0000-4000-8000-0000000000cb';
const CLIENT_C = '00000000-0000-4000-8000-0000000000cc';
const CLIENT_D = '00000000-0000-4000-8000-0000000000cd';

type Row = Record<string, unknown>;

/**
 * Cliente Supabase falso en memoria (patrón T3, extendido con
 * `in`): soporta select/insert/update/delete con eq/in/order/
 * limit/single y es thenable. En cada insert asigna `created_at`
 * secuenciales (base + N segundos) si la fila no lo trae.
 */
function fakeSupabase(seed: Record<string, Row[]>, userId: string | null) {
  const tables: Record<string, Row[]> = {};
  for (const [key, rows] of Object.entries(seed)) {
    tables[key] = rows.map((r) => ({ ...r }));
  }
  let counter = 0;
  const base = Date.parse('2026-12-14T17:00:00.000Z');
  const nextId = () => `fake-id-${++counter}`;

  const query = (table: string) => {
    let op: 'select' | 'insert' | 'update' | 'delete' = 'select';
    let insertRows: Row[] = [];
    let updatePatch: Row = {};
    const filters: Array<(r: Row) => boolean> = [];
    let orderCol: string | null = null;
    let orderAsc = true;
    let limitN: number | null = null;

    async function run(): Promise<{ data: Row[]; error: null }> {
      const rows = tables[table] ?? (tables[table] = []);
      if (op === 'insert') {
        const inserted = insertRows.map((r) => {
          const stamp = new Date(base + counter * 1000).toISOString();
          counter += 1;
          return {
            id: nextId(),
            created_at: stamp,
            updated_at: stamp,
            ...r,
          };
        });
        rows.push(...inserted);
        return { data: inserted, error: null };
      }
      if (op === 'update') {
        const matched = rows.filter((r) => filters.every((f) => f(r)));
        for (const row of matched) Object.assign(row, updatePatch);
        return { data: matched, error: null };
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
      if (limitN !== null) out = out.slice(0, limitN);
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
      update: (patch: Row) => {
        op = 'update';
        updatePatch = patch;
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
      limit: (n: number) => {
        limitN = n;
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
    client: client as unknown as SessionStoreClient & PrsStoreClient,
    tables,
  };
}

/** Base falsa: ejercicios semilla + plantilla Día A de Manuel. */
function seedDb() {
  return {
    exercises: EXERCISE_ROWS as unknown as Row[],
    workout_templates: [
      {
        id: TEMPLATE_ID,
        user_id: MANUEL_ID,
        folder: 'Powerlifting',
        name: 'Día A — Sentadilla',
      },
    ] as Row[],
    template_exercises: [
      {
        id: 'te-1',
        template_id: TEMPLATE_ID,
        exercise_id: SQUAT_ID,
        position: 0,
        target_sets: 4,
        target_rep_min: 3,
        target_rep_max: 6,
        target_rir: 2,
        target_rest_s: 240,
      },
      {
        id: 'te-2',
        template_id: TEMPLATE_ID,
        exercise_id: PRESS_ID,
        position: 1,
        target_sets: 4,
        target_rep_min: 3,
        target_rep_max: 6,
        target_rir: 2,
        target_rest_s: 240,
      },
    ] as Row[],
    workout_sessions: [] as Row[],
    sets: [] as Row[],
    personal_records: [] as Row[],
  };
}

async function startManuelSession(fake: ReturnType<typeof fakeSupabase>) {
  return startSession(fake.client, MANUEL_ID, {
    templateId: TEMPLATE_ID,
    clientId: CLIENT_1,
  });
}

async function saveEffectiveSet(
  fake: ReturnType<typeof fakeSupabase>,
  sessionId: string,
  exerciseId: string,
  weightKg: number,
  reps: number,
  clientId: string,
  isWarmup = false,
) {
  return saveSet(fake.client, MANUEL_ID, sessionId, {
    exerciseId,
    setIndex: 0,
    side: 'both',
    weightKg,
    reps,
    rir: 2,
    isWarmup,
    clientId,
  });
}

describe('Brzycki: 100 kg x 5 = 112.5 kg (plan T4, paso 1a)', () => {
  test('100 kg x 5 = 112.5 kg', () => {
    expect(estimateOneRepMax(100, 5)).toBeCloseTo(112.5);
  });
  test('100 kg x 1 = 100 kg; 100 kg x 10 ≈ 133.33 kg', () => {
    expect(estimateOneRepMax(100, 1)).toBeCloseTo(100);
    expect(estimateOneRepMax(100, 10)).toBeCloseTo(133.33, 2);
  });
  test('reps fuera de 1–10 no estiman 1RM', () => {
    expect(estimateOneRepMax(100, 0)).toBeNull();
    expect(estimateOneRepMax(100, 11)).toBeNull();
  });
});

describe('reps 11 no estiman 1RM (plan T4, paso 1b)', () => {
  test('60 kg x 12 = null', () => {
    expect(estimateOneRepMax(60, 12)).toBeNull();
  });
  test('peso 0 o negativo no estima 1RM', () => {
    expect(estimateOneRepMax(0, 5)).toBeNull();
    expect(estimateOneRepMax(-50, 5)).toBeNull();
  });
});

describe('repRangeOf', () => {
  test('1, 2–3, 4–6, 7–10, 11+', () => {
    expect(repRangeOf(1)).toBe('1');
    expect(repRangeOf(2)).toBe('2-3');
    expect(repRangeOf(3)).toBe('2-3');
    expect(repRangeOf(4)).toBe('4-6');
    expect(repRangeOf(6)).toBe('4-6');
    expect(repRangeOf(7)).toBe('7-10');
    expect(repRangeOf(10)).toBe('7-10');
    expect(repRangeOf(11)).toBe('11+');
    expect(repRangeOf(20)).toBe('11+');
  });
});

describe('prBarWidth (barras de ProgressChart)', () => {
  test('el PR más pesado es 100; la mitad, 50; cero, 0', () => {
    expect(prBarWidth(100, 100)).toBe(100);
    expect(prBarWidth(50, 100)).toBe(50);
    expect(prBarWidth(0, 100)).toBe(0);
    expect(prBarWidth(100, 0)).toBe(0);
  });
});

describe('banca sin pausa: etiqueta de 1RM no de competencia', () => {
  test('Press de banca lleva el aviso; sentadilla no', () => {
    expect(isBenchPressName('Press de banca')).toBe(true);
    expect(isBenchPressName('press de banca')).toBe(true);
    expect(isBenchPressName('Sentadilla trasera con barra')).toBe(false);
    const note = benchPressDisclaimer('Press de banca');
    expect(note).toContain('sin pausa controlada');
    expect(note).toContain('no es 1RM de competencia');
    expect(benchPressDisclaimer('Sentadilla trasera con barra')).toBeNull();
  });
});

describe('una serie de calentamiento no crea PR (plan T4, paso 1c)', () => {
  test('calentamiento 200 kg x 1 → PRs vacíos', async () => {
    const fake = fakeSupabase(seedDb(), MANUEL_ID);
    const session = await startManuelSession(fake);
    await saveEffectiveSet(
      fake,
      session.id!,
      SQUAT_ID,
      200,
      1,
      CLIENT_2,
      true,
    );
    expect(await getPrs(fake.client, MANUEL_ID, SQUAT_ID)).toEqual([]);
  });
  test('un calentamiento no mueve un PR ya existente', async () => {
    const fake = fakeSupabase(seedDb(), MANUEL_ID);
    const session = await startManuelSession(fake);
    await saveEffectiveSet(fake, session.id!, SQUAT_ID, 100, 5, CLIENT_2);
    await saveEffectiveSet(
      fake,
      session.id!,
      SQUAT_ID,
      200,
      1,
      CLIENT_3,
      true,
    );
    const prs = await getPrs(fake.client, MANUEL_ID, SQUAT_ID);
    expect(prs).toHaveLength(1);
    expect(prs[0].weightKg).toBe(100);
  });
});

describe('recomputePrs al guardar serie: el PR vive en la BD', () => {
  test('100 kg x 5 crea un PR en rango 4–6 con 1RM estimado 112.5', async () => {
    const fake = fakeSupabase(seedDb(), MANUEL_ID);
    const session = await startManuelSession(fake);
    await saveEffectiveSet(fake, session.id!, SQUAT_ID, 100, 5, CLIENT_2);
    const prs = await getPrs(fake.client, MANUEL_ID, SQUAT_ID);
    expect(prs).toHaveLength(1);
    expect(prs[0].repRange).toBe('4-6');
    expect(prs[0].weightKg).toBe(100);
    expect(prs[0].reps).toBe(5);
    expect(prs[0].estimatedOneRepMax).toBeCloseTo(112.5);
  });
  test('una serie mejor actualiza el PR; una peor no lo mueve', async () => {
    const fake = fakeSupabase(seedDb(), MANUEL_ID);
    const session = await startManuelSession(fake);
    await saveEffectiveSet(fake, session.id!, SQUAT_ID, 100, 5, CLIENT_2);
    await saveEffectiveSet(fake, session.id!, SQUAT_ID, 105, 5, CLIENT_3);
    let prs = await getPrs(fake.client, MANUEL_ID, SQUAT_ID);
    expect(prs).toHaveLength(1);
    expect(prs[0].weightKg).toBe(105);
    await saveEffectiveSet(fake, session.id!, SQUAT_ID, 90, 5, CLIENT_4);
    prs = await getPrs(fake.client, MANUEL_ID, SQUAT_ID);
    expect(prs).toHaveLength(1);
    expect(prs[0].weightKg).toBe(105);
  });
  test('rangos distintos conviven: 120 kg x 2 y 100 kg x 5', async () => {
    const fake = fakeSupabase(seedDb(), MANUEL_ID);
    const session = await startManuelSession(fake);
    await saveEffectiveSet(fake, session.id!, SQUAT_ID, 100, 5, CLIENT_2);
    await saveEffectiveSet(fake, session.id!, SQUAT_ID, 120, 2, CLIENT_3);
    const prs = sortPrsByRange(await getPrs(fake.client, MANUEL_ID, SQUAT_ID));
    expect(prs).toHaveLength(2);
    expect(prs[0].repRange).toBe('2-3');
    expect(prs[0].weightKg).toBe(120);
    expect(prs[1].repRange).toBe('4-6');
    expect(prs[1].weightKg).toBe(100);
  });
  test('60 kg x 12 crea PR en rango 11+ pero sin 1RM estimado', async () => {
    const fake = fakeSupabase(seedDb(), MANUEL_ID);
    const session = await startManuelSession(fake);
    await saveEffectiveSet(fake, session.id!, SQUAT_ID, 60, 12, CLIENT_2);
    const prs = await getPrs(fake.client, MANUEL_ID, SQUAT_ID);
    expect(prs).toHaveLength(1);
    expect(prs[0].repRange).toBe('11+');
    expect(prs[0].weightKg).toBe(60);
    expect(prs[0].estimatedOneRepMax).toBeNull();
  });
  test('recomputePrs directo no duplica: dos llamadas, un solo PR por rango', async () => {
    const fake = fakeSupabase(seedDb(), MANUEL_ID);
    const session = await startManuelSession(fake);
    await saveEffectiveSet(fake, session.id!, SQUAT_ID, 100, 5, CLIENT_2);
    await recomputePrs(fake.client, MANUEL_ID, SQUAT_ID);
    await recomputePrs(fake.client, MANUEL_ID, SQUAT_ID);
    const prs = await getPrs(fake.client, MANUEL_ID, SQUAT_ID);
    expect(prs).toHaveLength(1);
  });
  test('otro usuario no ve los PRs de Manuel', async () => {
    const fake = fakeSupabase(seedDb(), MANUEL_ID);
    const session = await startManuelSession(fake);
    await saveEffectiveSet(fake, session.id!, SQUAT_ID, 100, 5, CLIENT_2);
    expect(await getPrs(fake.client, OTHER_ID, SQUAT_ID)).toEqual([]);
    expect(await getPrs(fake.client, OTHER_ID)).toEqual([]);
  });
  test('getPrs sin ejercicio devuelve los PRs de todos los ejercicios', async () => {
    const fake = fakeSupabase(seedDb(), MANUEL_ID);
    const session = await startManuelSession(fake);
    await saveEffectiveSet(fake, session.id!, SQUAT_ID, 100, 5, CLIENT_2);
    await saveEffectiveSet(fake, session.id!, PRESS_ID, 80, 5, CLIENT_3);
    const prs = await getPrs(fake.client, MANUEL_ID);
    expect(prs).toHaveLength(2);
  });
});

describe('recomputePrs mantiene sets.is_pr (T14, fix c)', () => {
  test('la mejor serie queda is_pr=true y la superada vuelve a false', async () => {
    const fake = fakeSupabase(seedDb(), MANUEL_ID);
    const session = await startManuelSession(fake);
    await saveEffectiveSet(fake, session.id!, SQUAT_ID, 100, 5, CLIENT_2);
    await saveEffectiveSet(fake, session.id!, SQUAT_ID, 105, 5, CLIENT_3);
    const sets = fake.tables.sets as Row[];
    const byWeight = (w: number) => sets.find((s) => s.weight_kg === w);
    expect(byWeight(105)?.is_pr).toBe(true);
    expect(byWeight(100)?.is_pr).toBe(false);
  });
  test('una serie de calentamiento nunca queda is_pr=true', async () => {
    const fake = fakeSupabase(seedDb(), MANUEL_ID);
    const session = await startManuelSession(fake);
    await saveEffectiveSet(fake, session.id!, SQUAT_ID, 200, 1, CLIENT_2, true);
    const sets = fake.tables.sets as Row[];
    expect(sets).toHaveLength(1);
    expect(sets[0].is_pr).toBe(false);
  });
  test('dos rangos distintos tienen su propio is_pr=true', async () => {
    const fake = fakeSupabase(seedDb(), MANUEL_ID);
    const session = await startManuelSession(fake);
    await saveEffectiveSet(fake, session.id!, SQUAT_ID, 100, 5, CLIENT_2);
    await saveEffectiveSet(fake, session.id!, SQUAT_ID, 120, 2, CLIENT_3);
    const sets = fake.tables.sets as Row[];
    expect(sets.filter((s) => s.is_pr === true)).toHaveLength(2);
  });
});

describe('SessionSummary (S09, S10)', () => {
  const src = () =>
    fs.readFileSync(
      path.join(ROOT, 'components', 'SessionSummary.tsx'),
      'utf8',
    );
  test('muestra totales, comparación vs última vez y 1RM estimado Brzycki', () => {
    expect(src()).toContain('Resumen de sesión');
    expect(src()).toContain('1RM estimado');
    expect(src()).toContain('Brzycki');
    expect(src()).toContain('Primera vez con esta plantilla');
    expect(src()).toContain('sin comparación');
  });
  test('la banca lleva el aviso de sin pausa controlada', () => {
    expect(src()).toContain('sin pausa controlada');
    expect(src()).toContain('no es 1RM de competencia');
  });
  test('usa solo clases de tokens, sin hex crudo', () => {
    expect(src()).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
  });
});

describe('ProgressChart (S16)', () => {
  const src = () =>
    fs.readFileSync(
      path.join(ROOT, 'components', 'ProgressChart.tsx'),
      'utf8',
    );
  test('muestra PRs por rango con 1RM estimado y estado vacío', () => {
    expect(src()).toContain('Sin PRs aún');
    expect(src()).toContain('1RM estimado');
    expect(src()).toContain('estimado (Brzycki)');
  });
  test('usa solo clases de tokens, sin hex crudo', () => {
    expect(src()).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
  });
});

describe('ruta GET /api/progress/prs sin entorno Supabase', () => {
  test('sin entorno: 500 server_error genérico', async () => {
    const { GET } = await import('../app/api/progress/prs/route');
    const res = await GET(
      new Request('http://localhost/api/progress/prs'),
    );
    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({ error: 'server_error' });
  });
  test('exercise_id no-uuid: 400 invalid_input antes de tocar Supabase', async () => {
    const { GET } = await import('../app/api/progress/prs/route');
    const res = await GET(
      new Request('http://localhost/api/progress/prs?exercise_id=no-uuid'),
    );
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: 'invalid_input' });
  });
});
