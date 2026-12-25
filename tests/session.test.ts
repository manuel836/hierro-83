/**
 * Tests de registro de sesión F01 (T3, S10).
 *
 * TDD: estos tests se escribieron antes que la implementación.
 * El store usa un cliente de datos falso en memoria (patrón
 * T1/T2): la visibilidad la impone RLS en la base de datos
 * (user_id propio); la sesión activa única la garantiza el
 * índice parcial `sessions_one_active_per_user`, no la UI.
 * El falso asigna `created_at` secuenciales en cada insert
 * para que el orden "última vez" sea determinista.
 */
import { describe, expect, test } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { SEED_EXERCISES } from '../lib/exercises/seed-exercises';
import type { ExerciseRow } from '../lib/exercises/search';
import { SEED_TEMPLATES } from '../lib/templates/seed-templates';
import {
  finishSchema,
  pauseSchema,
  sessionCreateSchema,
  setCreateSchema,
} from '../lib/validation/set';
import {
  autofillFor,
  countSets,
  finishSession,
  getSession,
  pauseSession,
  saveSet,
  startSession,
  summarizeSession,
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
const CLIENT_E = '00000000-0000-4000-8000-0000000000ce';

type Row = Record<string, unknown>;

/**
 * Cliente de datos falso en memoria (patrón T2, extendido):
 * soporta select/insert/update/delete con eq/in/order/limit/
 * single y es thenable. En cada insert asigna `created_at`
 * secuenciales (base + N segundos) si la fila no lo trae.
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
          const stamp = new Date(
            base + counter * 1000,
          ).toISOString();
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
    client: client as unknown as SessionStoreClient,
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
  };
}

async function startManuelSession(fake: ReturnType<typeof fakeDb>) {
  return startSession(fake.client, MANUEL_ID, {
    templateId: TEMPLATE_ID,
    clientId: CLIENT_1,
  });
}

describe('guardar serie 100 kg x 5 y autocompletar (plan T3, paso 1a)', () => {
  test('autofill devuelve la última serie no calentamiento del ejercicio', async () => {
    const fake = fakeDb(seedDb(), MANUEL_ID);
    const session = await startManuelSession(fake);
    await saveSet(fake.client, MANUEL_ID, session.id!, {
      exerciseId: SQUAT_ID,
      setIndex: 0,
      side: 'both',
      weightKg: 100,
      reps: 5,
      rir: 2,
      isWarmup: false,
      clientId: CLIENT_2,
    });
    expect(await autofillFor(fake.client, MANUEL_ID, SQUAT_ID)).toEqual({
      weightKg: 100,
      reps: 5,
      rir: 2,
    });
  });

  test('una serie de calentamiento no alimenta el autofill', async () => {
    const fake = fakeDb(seedDb(), MANUEL_ID);
    const session = await startManuelSession(fake);
    await saveSet(fake.client, MANUEL_ID, session.id!, {
      exerciseId: SQUAT_ID,
      setIndex: 0,
      side: 'both',
      weightKg: 60,
      reps: 5,
      rir: 5,
      isWarmup: true,
      clientId: CLIENT_3,
    });
    expect(await autofillFor(fake.client, MANUEL_ID, SQUAT_ID)).toBeNull();
  });

  test('sin historial el autofill es null', async () => {
    const fake = fakeDb(seedDb(), MANUEL_ID);
    expect(await autofillFor(fake.client, MANUEL_ID, SQUAT_ID)).toBeNull();
  });

  test('el autofill toma la serie más reciente, no la primera', async () => {
    const fake = fakeDb(seedDb(), MANUEL_ID);
    const session = await startManuelSession(fake);
    await saveSet(fake.client, MANUEL_ID, session.id!, {
      exerciseId: SQUAT_ID,
      setIndex: 0,
      side: 'both',
      weightKg: 100,
      reps: 5,
      rir: 2,
      isWarmup: false,
      clientId: CLIENT_4,
    });
    await saveSet(fake.client, MANUEL_ID, session.id!, {
      exerciseId: SQUAT_ID,
      setIndex: 1,
      side: 'both',
      weightKg: 102.5,
      reps: 5,
      rir: 1,
      isWarmup: false,
      clientId: CLIENT_5,
    });
    expect(await autofillFor(fake.client, MANUEL_ID, SQUAT_ID)).toEqual({
      weightKg: 102.5,
      reps: 5,
      rir: 1,
    });
  });
});

describe('peso 0 o reps 0 no se guardan (plan T3, paso 1b)', () => {
  test('peso 0 rechaza con 400 y error vinculado a weightKg', async () => {
    const fake = fakeDb(seedDb(), MANUEL_ID);
    const session = await startManuelSession(fake);
    await expect(
      saveSet(fake.client, MANUEL_ID, session.id!, {
        exerciseId: SQUAT_ID,
        setIndex: 0,
        side: 'both',
        weightKg: 0,
        reps: 5,
        rir: 2,
        isWarmup: false,
        clientId: CLIENT_6,
      }),
    ).rejects.toMatchObject({
      status: 400,
      fieldErrors: { weightKg: expect.any(Array) },
    });
    expect(await countSets(fake.client, MANUEL_ID)).toBe(0);
  });

  test('reps 0 rechaza con 400 y error vinculado a reps', async () => {
    const fake = fakeDb(seedDb(), MANUEL_ID);
    const session = await startManuelSession(fake);
    await expect(
      saveSet(fake.client, MANUEL_ID, session.id!, {
        exerciseId: SQUAT_ID,
        setIndex: 0,
        side: 'both',
        weightKg: 100,
        reps: 0,
        rir: 2,
        isWarmup: false,
        clientId: CLIENT_7,
      }),
    ).rejects.toMatchObject({
      status: 400,
      fieldErrors: { reps: expect.any(Array) },
    });
    expect(await countSets(fake.client, MANUEL_ID)).toBe(0);
  });

  test('el esquema zod rechaza RIR 11 y clientId no-uuid', () => {
    expect(
      setCreateSchema.safeParse({
        exerciseId: SQUAT_ID,
        setIndex: 0,
        side: 'both',
        weightKg: 100,
        reps: 5,
        rir: 11,
        isWarmup: false,
        clientId: CLIENT_2,
      }).success,
    ).toBe(false);
    expect(
      setCreateSchema.safeParse({
        exerciseId: SQUAT_ID,
        setIndex: 0,
        side: 'both',
        weightKg: 100,
        reps: 5,
        rir: 2,
        isWarmup: false,
        clientId: 'c1',
      }).success,
    ).toBe(false);
  });
});

describe('dos sesiones activas a la vez son imposibles (plan T3, paso 1c)', () => {
  test('segunda sesión activa da 409', async () => {
    const fake = fakeDb(seedDb(), MANUEL_ID);
    await startManuelSession(fake);
    await expect(
      startSession(fake.client, MANUEL_ID, {
        templateId: TEMPLATE_ID,
        clientId: CLIENT_8,
      }),
    ).rejects.toMatchObject({ status: 409, code: 'active_session_exists' });
  });

  test('una sesión pausada también bloquea una nueva', async () => {
    const fake = fakeDb(seedDb(), MANUEL_ID);
    const session = await startManuelSession(fake);
    await pauseSession(fake.client, MANUEL_ID, session.id!, {
      action: 'pause',
    });
    await expect(
      startSession(fake.client, MANUEL_ID, {
        templateId: TEMPLATE_ID,
        clientId: CLIENT_9,
      }),
    ).rejects.toMatchObject({ status: 409 });
  });

  test('tras terminar sí se puede empezar otra', async () => {
    const fake = fakeDb(seedDb(), MANUEL_ID);
    const session = await startManuelSession(fake);
    await finishSession(fake.client, MANUEL_ID, session.id!, {});
    const next = await startSession(fake.client, MANUEL_ID, {
      templateId: TEMPLATE_ID,
      clientId: CLIENT_A,
    });
    expect(next.status).toBe('active');
    expect(next.id).not.toBe(session.id);
  });

  test('otro usuario sí puede tener su propia sesión activa', async () => {
    const fake = fakeDb(seedDb(), MANUEL_ID);
    await startManuelSession(fake);
    const other = await startSession(fake.client, OTHER_ID, {
      clientId: CLIENT_B,
    });
    expect(other.status).toBe('active');
  });
});

describe('reintento con el mismo client_id no duplica (plan T3, paso 1d)', () => {
  test('dos saveSet con el mismo client_id dejan 1 sola serie', async () => {
    const fake = fakeDb(seedDb(), MANUEL_ID);
    const session = await startManuelSession(fake);
    const first = await saveSet(fake.client, MANUEL_ID, session.id!, {
      exerciseId: SQUAT_ID,
      setIndex: 0,
      side: 'both',
      weightKg: 100,
      reps: 5,
      rir: 2,
      isWarmup: false,
      clientId: CLIENT_C,
    });
    expect(first.deduped).toBe(false);
    const second = await saveSet(fake.client, MANUEL_ID, session.id!, {
      exerciseId: SQUAT_ID,
      setIndex: 0,
      side: 'both',
      weightKg: 100,
      reps: 5,
      rir: 2,
      isWarmup: false,
      clientId: CLIENT_C,
    });
    expect(second.deduped).toBe(true);
    expect(second.set.id).toBe(first.set.id);
    expect(await countSets(fake.client, MANUEL_ID)).toBe(1);
  });

  test('client_id distinto sí crea otra serie', async () => {
    const fake = fakeDb(seedDb(), MANUEL_ID);
    const session = await startManuelSession(fake);
    await saveSet(fake.client, MANUEL_ID, session.id!, {
      exerciseId: SQUAT_ID,
      setIndex: 0,
      side: 'both',
      weightKg: 100,
      reps: 5,
      rir: 2,
      isWarmup: false,
      clientId: CLIENT_C,
    });
    await saveSet(fake.client, MANUEL_ID, session.id!, {
      exerciseId: SQUAT_ID,
      setIndex: 1,
      side: 'both',
      weightKg: 100,
      reps: 5,
      rir: 2,
      isWarmup: false,
      clientId: CLIENT_D,
    });
    expect(await countSets(fake.client, MANUEL_ID)).toBe(2);
  });
});

describe('pausar y reanudar', () => {
  test('pausar cambia a paused y reanudar vuelve a active', async () => {
    const fake = fakeDb(seedDb(), MANUEL_ID);
    const session = await startManuelSession(fake);
    const paused = await pauseSession(fake.client, MANUEL_ID, session.id!, {
      action: 'pause',
    });
    expect(paused.status).toBe('paused');
    const resumed = await pauseSession(fake.client, MANUEL_ID, session.id!, {
      action: 'resume',
    });
    expect(resumed.status).toBe('active');
  });

  test('pausar dos veces o reanudar una activa da 409', async () => {
    const fake = fakeDb(seedDb(), MANUEL_ID);
    const session = await startManuelSession(fake);
    await pauseSession(fake.client, MANUEL_ID, session.id!, {
      action: 'pause',
    });
    await expect(
      pauseSession(fake.client, MANUEL_ID, session.id!, {
        action: 'pause',
      }),
    ).rejects.toMatchObject({ status: 409 });
    await pauseSession(fake.client, MANUEL_ID, session.id!, {
      action: 'resume',
    });
    await expect(
      pauseSession(fake.client, MANUEL_ID, session.id!, {
        action: 'resume',
      }),
    ).rejects.toMatchObject({ status: 409 });
  });

  test('guardar serie en sesión pausada da 409', async () => {
    const fake = fakeDb(seedDb(), MANUEL_ID);
    const session = await startManuelSession(fake);
    await pauseSession(fake.client, MANUEL_ID, session.id!, {
      action: 'pause',
    });
    await expect(
      saveSet(fake.client, MANUEL_ID, session.id!, {
        exerciseId: SQUAT_ID,
        setIndex: 0,
        side: 'both',
        weightKg: 100,
        reps: 5,
        rir: 2,
        isWarmup: false,
        clientId: CLIENT_E,
      }),
    ).rejects.toMatchObject({ status: 409, code: 'session_not_active' });
  });
});

describe('terminar sesión y resumen vs última vez', () => {
  test('finish marca completed, pone ended_at y devuelve resumen', async () => {
    const fake = fakeDb(seedDb(), MANUEL_ID);
    const session = await startManuelSession(fake);
    await saveSet(fake.client, MANUEL_ID, session.id!, {
      exerciseId: SQUAT_ID,
      setIndex: 0,
      side: 'both',
      weightKg: 100,
      reps: 5,
      rir: 2,
      isWarmup: false,
      clientId: CLIENT_2,
    });
    await saveSet(fake.client, MANUEL_ID, session.id!, {
      exerciseId: SQUAT_ID,
      setIndex: 1,
      side: 'both',
      weightKg: 100,
      reps: 5,
      rir: 2,
      isWarmup: false,
      clientId: CLIENT_3,
    });
    const { session: done, summary } = await finishSession(
      fake.client,
      MANUEL_ID,
      session.id!,
      {},
    );
    expect(done.status).toBe('completed');
    expect(done.ended_at).toBeTruthy();
    expect(summary.totalSets).toBe(2);
    expect(summary.totalVolumeKg).toBe(1000);
    expect(summary.perExercise).toHaveLength(1);
    expect(summary.perExercise[0].previousBestSet).toBeNull();
  });

  test('la segunda sesión compara con la primera: +2.5 kg', async () => {
    const fake = fakeDb(seedDb(), MANUEL_ID);
    const first = await startManuelSession(fake);
    await saveSet(fake.client, MANUEL_ID, first.id!, {
      exerciseId: SQUAT_ID,
      setIndex: 0,
      side: 'both',
      weightKg: 100,
      reps: 5,
      rir: 2,
      isWarmup: false,
      clientId: CLIENT_2,
    });
    await finishSession(fake.client, MANUEL_ID, first.id!, {});
    const second = await startSession(fake.client, MANUEL_ID, {
      templateId: TEMPLATE_ID,
      clientId: CLIENT_4,
    });
    await saveSet(fake.client, MANUEL_ID, second.id!, {
      exerciseId: SQUAT_ID,
      setIndex: 0,
      side: 'both',
      weightKg: 102.5,
      reps: 5,
      rir: 2,
      isWarmup: false,
      clientId: CLIENT_5,
    });
    const { summary } = await finishSession(
      fake.client,
      MANUEL_ID,
      second.id!,
      {},
    );
    expect(summary.perExercise[0].bestSet).toMatchObject({
      weightKg: 102.5,
      reps: 5,
    });
    expect(summary.perExercise[0].previousBestSet).toMatchObject({
      weightKg: 100,
      reps: 5,
    });
    expect(summary.perExercise[0].deltaKg).toBe(2.5);
  });

  test('el calentamiento no cuenta en volumen ni en totales', () => {
    const summary = summarizeSession(
      [
        {
          exercise_id: SQUAT_ID,
          weight_kg: 60,
          reps: 5,
          is_warmup: true,
        },
        {
          exercise_id: SQUAT_ID,
          weight_kg: 100,
          reps: 5,
          is_warmup: false,
        },
      ],
      [],
    );
    expect(summary.totalSets).toBe(1);
    expect(summary.totalVolumeKg).toBe(500);
  });

  test('terminar dos veces da 409', async () => {
    const fake = fakeDb(seedDb(), MANUEL_ID);
    const session = await startManuelSession(fake);
    await finishSession(fake.client, MANUEL_ID, session.id!, {});
    await expect(
      finishSession(fake.client, MANUEL_ID, session.id!, {}),
    ).rejects.toMatchObject({ status: 409 });
  });
});

describe('visibilidad: solo la sesión propia', () => {
  test('getSession de otro usuario da 404', async () => {
    const fake = fakeDb(seedDb(), MANUEL_ID);
    const session = await startManuelSession(fake);
    await expect(
      getSession(fake.client, OTHER_ID, session.id!),
    ).rejects.toMatchObject({ status: 404 });
  });

  test('guardar serie en sesión de otro usuario da 404', async () => {
    const fake = fakeDb(seedDb(), MANUEL_ID);
    const session = await startManuelSession(fake);
    await expect(
      saveSet(fake.client, OTHER_ID, session.id!, {
        exerciseId: SQUAT_ID,
        setIndex: 0,
        side: 'both',
        weightKg: 100,
        reps: 5,
        rir: 2,
        isWarmup: false,
        clientId: CLIENT_2,
      }),
    ).rejects.toMatchObject({ status: 404 });
  });

  test('getSession devuelve la sesión con series y plantilla', async () => {
    const fake = fakeDb(seedDb(), MANUEL_ID);
    const session = await startManuelSession(fake);
    await saveSet(fake.client, MANUEL_ID, session.id!, {
      exerciseId: SQUAT_ID,
      setIndex: 0,
      side: 'both',
      weightKg: 100,
      reps: 5,
      rir: 2,
      isWarmup: false,
      clientId: CLIENT_2,
    });
    const detail = await getSession(fake.client, MANUEL_ID, session.id!);
    expect(detail.sets).toHaveLength(1);
    expect(detail.template?.name).toBe('Día A — Sentadilla');
    expect(detail.template?.exercises).toHaveLength(2);
  });
});

describe('validación zod en el borde (sesión y pausa)', () => {
  test('crear sesión: templateId opcional, clientId uuid obligatorio', () => {
    expect(
      sessionCreateSchema.safeParse({ clientId: CLIENT_1 }).success,
    ).toBe(true);
    expect(
      sessionCreateSchema.safeParse({
        templateId: TEMPLATE_ID,
        clientId: CLIENT_1,
      }).success,
    ).toBe(true);
    expect(
      sessionCreateSchema.safeParse({ templateId: 'no-uuid' }).success,
    ).toBe(false);
  });

  test('pausa: action solo pause o resume', () => {
    expect(pauseSchema.safeParse({ action: 'pause' }).success).toBe(true);
    expect(pauseSchema.safeParse({ action: 'resume' }).success).toBe(true);
    expect(pauseSchema.safeParse({}).success).toBe(true);
    expect(pauseSchema.safeParse({ action: 'terminar' }).success).toBe(
      false,
    );
  });

  test('finish: survey_post opcional', () => {
    expect(finishSchema.safeParse({}).success).toBe(true);
    expect(
      finishSchema.safeParse({ surveyPost: { energia: 7 } }).success,
    ).toBe(true);
  });
});

describe('SetRow (S10)', () => {
  const src = () =>
    fs.readFileSync(path.join(ROOT, 'components', 'SetRow.tsx'), 'utf8');

  test('fila de 48 px con peso, reps y RIR, unilateral, warmup y PR', () => {
    expect(src()).toContain('h-12');
    expect(src()).toContain('Peso');
    expect(src()).toContain('Reps');
    expect(src()).toContain('RIR');
    expect(src()).toContain('Izquierda');
    expect(src()).toContain('Derecha');
    expect(src()).toContain('Calentamiento');
    expect(src()).toContain('¡Nuevo PR!');
    expect(src()).toContain('última vez');
    expect(src()).toContain('Guardar serie');
  });

  test('usa solo clases de tokens, sin hex crudo', () => {
    expect(src()).not.toMatch(/#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})\b/);
    expect(src()).toContain('bg-surface');
    expect(src()).toContain('text-muted');
  });

  test('campos numéricos con inputmode decimal y errores vinculados', () => {
    expect(src()).toContain('inputMode="decimal"');
    expect(src()).toContain('aria-invalid');
    expect(src()).toContain('aria-describedby');
  });
});

describe('RestTimer (S10)', () => {
  const src = () =>
    fs.readFileSync(path.join(ROOT, 'components', 'RestTimer.tsx'), 'utf8');

  test('chips rápidos 30 s–5 min y ajuste ±15 s', () => {
    for (const label of ['30 s', '1 min', '2 min', '3 min', '5 min']) {
      expect(src()).toContain(label);
    }
    expect(src()).toContain('15 s');
  });

  test('estados running, paused y finished, y arranca al guardar serie', () => {
    expect(src()).toContain('Descansando');
    expect(src()).toContain('Pausa');
    expect(src()).toContain('Reanudar');
    expect(src()).toContain('¡Descanso terminado!');
    expect(src()).toContain('endAt');
  });

  test('usa solo clases de tokens, sin hex crudo', () => {
    expect(src()).not.toMatch(/#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})\b/);
    expect(src()).toContain('bg-surface');
  });
});

describe('página de sesión (S10)', () => {
  const src = () =>
    fs.readFileSync(
      path.join(ROOT, 'components', 'session', 'SessionScreen.tsx'),
      'utf8',
    );

  test('se abre igual en su dirección de siempre y en la del entreno en curso', () => {
    for (const route of ['[id]', 'sesion']) {
      const page = path.join(ROOT, 'app', '(tabs)', 'entreno', route, 'page.tsx');
      expect(fs.readFileSync(page, 'utf8')).toContain('<SessionScreen');
    }
  });

  test('carga la sesión, muestra SetRow y RestTimer, pausar y terminar', () => {
    expect(src()).toContain('SetRow');
    expect(src()).toContain('RestTimer');
    expect(src()).toContain('Pausar');
    expect(src()).toContain('Terminar sesión');
    // T4: el resumen vive en components/SessionSummary (con su
    // aria-label "Resumen de sesión"); la página lo usa.
    expect(src()).toContain('<SessionSummary summary={summary} />');
    expect(src()).toContain('Sin series aún');
  });
});

describe('elegir plantilla existente (mínimo T3 para F01)', () => {
  const src = () =>
    fs.readFileSync(
      path.join(ROOT, 'app', '(tabs)', 'entreno', 'page.tsx'),
      'utf8',
    );

  test('el botón Empezar de la plantilla crea la sesión y navega a ella', () => {
    // Con o sin señal: lib/sessions/start.ts, probado en session-start.test.ts.
    expect(src()).toContain('startWorkout(choice)');
    expect(src()).toContain('router.push(sessionHref(sessionId))');
    expect(src()).toContain('start({ templateId: id })');
  });
});

describe('rutas /api/sessions sin entorno de Neon', () => {
  // No hay .env.local ni vars en el entorno: getServerClient tira
  // y la ruta debe devolver el error genérico, sin exponer el detalle.
  test('POST /api/sessions con body inválido: 400 antes de tocar la base', async () => {
    const { POST } = await import('../app/api/sessions/route');
    const res = await POST(
      new Request('http://localhost/api/sessions', {
        method: 'POST',
        body: JSON.stringify({ templateId: 'no-uuid' }),
      }),
    );
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: 'invalid_input' });
  });

  test('POST /api/sessions con body válido sin entorno: 500 genérico', async () => {
    const { POST } = await import('../app/api/sessions/route');
    const res = await POST(
      new Request('http://localhost/api/sessions', {
        method: 'POST',
        body: JSON.stringify({
          templateId: TEMPLATE_ID,
          clientId: CLIENT_1,
        }),
      }),
    );
    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({ error: 'server_error' });
  });

  test('GET /api/sessions/[id] con id no-uuid: 400; con uuid sin entorno: 500', async () => {
    const { GET } = await import('../app/api/sessions/[id]/route');
    const bad = await GET(new Request('http://localhost/api/sessions/x'), {
      params: Promise.resolve({ id: 'x' }),
    });
    expect(bad.status).toBe(400);
    expect(await bad.json()).toEqual({ error: 'invalid_input' });

    const ok = await GET(
      new Request(
        'http://localhost/api/sessions/00000000-0000-4000-8000-000000000001',
      ),
      { params: Promise.resolve({ id: '00000000-0000-4000-8000-000000000001' }) },
    );
    expect(ok.status).toBe(500);
    expect(await ok.json()).toEqual({ error: 'server_error' });
  });

  test('POST sets con peso 0: 400 con error vinculado a weightKg, sin base', async () => {
    const { POST } = await import('../app/api/sessions/[id]/sets/route');
    const res = await POST(
      new Request(
        'http://localhost/api/sessions/00000000-0000-4000-8000-000000000001/sets',
        {
          method: 'POST',
          body: JSON.stringify({
            exerciseId: SQUAT_ID,
            setIndex: 0,
            side: 'both',
            weightKg: 0,
            reps: 5,
            rir: 2,
            isWarmup: false,
            clientId: CLIENT_2,
          }),
        },
      ),
      { params: Promise.resolve({ id: '00000000-0000-4000-8000-000000000001' }) },
    );
    expect(res.status).toBe(400);
    const body = (await res.json()) as {
      error: string;
      fieldErrors: Record<string, string[]>;
    };
    expect(body.error).toBe('invalid_input');
    expect(body.fieldErrors.weightKg).toBeDefined();
  });

  test('POST sets con reps 0: 400 con error vinculado a reps', async () => {
    const { POST } = await import('../app/api/sessions/[id]/sets/route');
    const res = await POST(
      new Request(
        'http://localhost/api/sessions/00000000-0000-4000-8000-000000000001/sets',
        {
          method: 'POST',
          body: JSON.stringify({
            exerciseId: SQUAT_ID,
            setIndex: 0,
            side: 'both',
            weightKg: 100,
            reps: 0,
            rir: 2,
            isWarmup: false,
            clientId: CLIENT_2,
          }),
        },
      ),
      { params: Promise.resolve({ id: '00000000-0000-4000-8000-000000000001' }) },
    );
    expect(res.status).toBe(400);
    const body = (await res.json()) as {
      error: string;
      fieldErrors: Record<string, string[]>;
    };
    expect(body.fieldErrors.reps).toBeDefined();
  });

  test('POST pause con action inválida: 400; con uuid sin entorno: 500', async () => {
    const { POST } = await import('../app/api/sessions/[id]/pause/route');
    const bad = await POST(
      new Request(
        'http://localhost/api/sessions/00000000-0000-4000-8000-000000000001/pause',
        { method: 'POST', body: JSON.stringify({ action: 'terminar' }) },
      ),
      { params: Promise.resolve({ id: '00000000-0000-4000-8000-000000000001' }) },
    );
    expect(bad.status).toBe(400);
    expect(await bad.json()).toEqual({ error: 'invalid_input' });

    const ok = await POST(
      new Request(
        'http://localhost/api/sessions/00000000-0000-4000-8000-000000000001/pause',
        { method: 'POST', body: JSON.stringify({ action: 'pause' }) },
      ),
      { params: Promise.resolve({ id: '00000000-0000-4000-8000-000000000001' }) },
    );
    expect(ok.status).toBe(500);
    expect(await ok.json()).toEqual({ error: 'server_error' });
  });

  test('POST finish con uuid sin entorno: 500 genérico', async () => {
    const { POST } = await import('../app/api/sessions/[id]/finish/route');
    const res = await POST(
      new Request(
        'http://localhost/api/sessions/00000000-0000-4000-8000-000000000001/finish',
        { method: 'POST', body: JSON.stringify({}) },
      ),
      { params: Promise.resolve({ id: '00000000-0000-4000-8000-000000000001' }) },
    );
    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({ error: 'server_error' });
  });
});
