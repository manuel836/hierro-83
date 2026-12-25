/**
 * Sesiones flexibles: ejercicios de la sesión, corrección de series,
 * descarte, historial por ejercicio, sugerencia y calentamiento.
 */
import { describe, expect, test } from 'vitest';
import {
  addSessionExercise,
  deleteSet,
  discardSession,
  finishSession,
  getSession,
  removeSessionExercise,
  replaceSessionExercise,
  saveSet,
  startSession,
  updateSet,
  type SessionStoreClient,
} from '../lib/sessions/store';
import { allowsNoLoad, loadText } from '../lib/sessions/load';
import { isEmptyChange } from '../lib/sync/queue';
import { suggestNext } from '../lib/sessions/suggest';
import { warmupPlan } from '../lib/sessions/warmup';
import { setCreateSchema, setUpdateSchema } from '../lib/validation/set';

const USER = '11111111-1111-4111-8111-111111111111';
const OTHER = '22222222-2222-4222-8222-222222222222';
const TEMPLATE = '33333333-3333-4333-8333-333333333333';
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const SQUAT = id(1);
const PRESS = id(2);
const CURL = id(3);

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

function setup(extra: Record<string, Row[]> = {}) {
  return fakeDb(
    {
      exercises: [
        { id: SQUAT, name: 'Sentadilla trasera con barra', equipment: ['barra'], unilateral: false },
        { id: PRESS, name: 'Press de banca', equipment: ['barra'], unilateral: false },
        { id: CURL, name: 'Curl', equipment: ['mancuernas'], unilateral: true },
      ],
      workout_templates: [{ id: TEMPLATE, user_id: USER, folder: '', name: 'Día A' }],
      template_exercises: [
        { template_id: TEMPLATE, exercise_id: PRESS, position: 1, superset: 1, target_rest_s: 90, notes: 'pausa' },
        { template_id: TEMPLATE, exercise_id: SQUAT, position: 0, superset: 1, target_sets: 4 },
      ],
      workout_sessions: [],
      session_exercises: [],
      sets: [],
      personal_records: [],
      ...extra,
    },
    USER,
  );
}

let clients = 100;
const start = (fake: ReturnType<typeof setup>, templateId?: string) =>
  startSession(fake.client, USER, { templateId, clientId: id(++clients) });

async function save(
  fake: ReturnType<typeof setup>,
  sessionId: string,
  weightKg: number,
  reps: number,
  extra: { exerciseId?: string; isWarmup?: boolean; setType?: 'drop' | 'failure' } = {},
) {
  const { set } = await saveSet(fake.client, USER, sessionId, {
    exerciseId: SQUAT,
    setIndex: 0,
    weightKg,
    reps,
    clientId: id(++clients),
    ...extra,
  });
  return set;
}

const prs = (fake: ReturnType<typeof setup>) =>
  fake.tables.personal_records.map((r) => [r.rep_range, r.weight_kg, r.reps]);

const ids = async (fake: ReturnType<typeof setup>, sessionId: string) =>
  (await getSession(fake.client, USER, sessionId)).exercises.map((e) => e.exercise_id);

describe('ejercicios de la sesión', () => {
  test('al empezar se copia la plantilla con superserie, objetivos y notas', async () => {
    const fake = setup();
    const session = await start(fake, TEMPLATE);
    expect(fake.tables.session_exercises).toHaveLength(2);
    const detail = await getSession(fake.client, USER, session.id!);
    expect(detail.exercises.map((e) => e.exercise_id)).toEqual([SQUAT, PRESS]);
    expect(detail.exercises[1]).toMatchObject({
      exercise_name: 'Press de banca',
      superset: 1,
      target_rest_s: 90,
      notes: 'pausa',
      unilateral: false,
      imageUrl: null,
    });
  });

  test('si la copia falla no queda una sesión vacía', async () => {
    const fake = setup();
    const broken = {
      from: (table: string) => {
        if (table === 'session_exercises') throw new Error('boom');
        return fake.client.from(table);
      },
    } as unknown as SessionStoreClient;
    await expect(
      startSession(broken, USER, { templateId: TEMPLATE, clientId: id(9) }),
    ).rejects.toMatchObject({ status: 500 });
    expect(fake.tables.workout_sessions).toHaveLength(0);
  });

  test('añadir va al final y no se repite', async () => {
    const fake = setup();
    const session = await start(fake, TEMPLATE);
    await addSessionExercise(fake.client, USER, session.id!, CURL);
    expect(await ids(fake, session.id!)).toEqual([SQUAT, PRESS, CURL]);
    await expect(
      addSessionExercise(fake.client, USER, session.id!, CURL),
    ).rejects.toMatchObject({ status: 409, code: 'already_added' });
    await expect(
      addSessionExercise(fake.client, OTHER, session.id!, CURL),
    ).rejects.toMatchObject({ status: 404 });
  });

  test('quitar y cambiar respetan las series registradas', async () => {
    const fake = setup();
    const session = await start(fake, TEMPLATE);
    await save(fake, session.id!, 100, 5);
    await expect(
      removeSessionExercise(fake.client, USER, session.id!, SQUAT),
    ).rejects.toMatchObject({ status: 409, code: 'has_sets' });
    await expect(
      replaceSessionExercise(fake.client, USER, session.id!, SQUAT, CURL),
    ).rejects.toMatchObject({ code: 'has_sets' });
    await replaceSessionExercise(fake.client, USER, session.id!, PRESS, CURL);
    const detail = await getSession(fake.client, USER, session.id!);
    expect(detail.exercises[1]).toMatchObject({ exercise_id: CURL, target_rest_s: 90 });
  });

  test('cambiar un ejercicio del programa borra los pesos del anterior', async () => {
    const fake = setup();
    const session = await start(fake, TEMPLATE);
    for (const row of fake.tables.session_exercises) {
      row.planned_sets = [{ reps: 5, weightKg: 140 }];
    }
    await replaceSessionExercise(fake.client, USER, session.id!, PRESS, CURL);
    const row = (exerciseId: string) =>
      fake.tables.session_exercises.find((r) => r.exercise_id === exerciseId);
    expect(row(CURL)?.planned_sets).toEqual([]);
    expect(row(SQUAT)?.planned_sets).toHaveLength(1);
  });

  test('sesión antigua sin filas: usa la plantilla y la materializa al cambiar', async () => {
    const fake = setup();
    const session = await start(fake, TEMPLATE);
    fake.tables.session_exercises = [];
    expect(await ids(fake, session.id!)).toEqual([SQUAT, PRESS]);
    await addSessionExercise(fake.client, USER, session.id!, CURL);
    expect(fake.tables.session_exercises).toHaveLength(3);
  });

  test('quitar todos no hace reaparecer la plantilla', async () => {
    const fake = setup();
    const session = await start(fake, TEMPLATE);
    await removeSessionExercise(fake.client, USER, session.id!, SQUAT);
    await removeSessionExercise(fake.client, USER, session.id!, PRESS);
    expect(await ids(fake, session.id!)).toEqual([]);
  });

  test('una sesión terminada no admite cambios de ejercicios ni descarte', async () => {
    const fake = setup();
    const session = await start(fake, TEMPLATE);
    await finishSession(fake.client, USER, session.id!, {});
    for (const attempt of [
      () => addSessionExercise(fake.client, USER, session.id!, CURL),
      () => removeSessionExercise(fake.client, USER, session.id!, PRESS),
      () => discardSession(fake.client, USER, session.id!),
    ]) {
      await expect(attempt()).rejects.toMatchObject({ code: 'session_finished' });
    }
  });
});

describe('corregir y borrar series', () => {
  test('bajar el peso de la serie con PR recalcula la marca', async () => {
    const fake = setup();
    const session = await start(fake);
    await save(fake, session.id!, 100, 5);
    const top = await save(fake, session.id!, 120, 5);
    await updateSet(fake.client, USER, session.id!, top.id!, { weightKg: 90 });
    expect(prs(fake)).toEqual([['4-6', 100, 5]]);
  });

  test('borrar la única serie elimina el PR; con otra, baja a esa', async () => {
    const fake = setup();
    const session = await start(fake);
    const first = await save(fake, session.id!, 100, 5);
    const top = await save(fake, session.id!, 120, 5);
    await deleteSet(fake.client, USER, session.id!, top.id!);
    expect(prs(fake)).toEqual([['4-6', 100, 5]]);
    expect(fake.tables.sets[0].is_pr).toBe(true);
    await deleteSet(fake.client, USER, session.id!, first.id!);
    expect(prs(fake)).toEqual([]);
  });

  test('cambiar las reps mueve el PR de rango y marcar calentamiento lo quita', async () => {
    const fake = setup();
    const session = await start(fake);
    const set = await save(fake, session.id!, 100, 5);
    await updateSet(fake.client, USER, session.id!, set.id!, { reps: 8 });
    expect(prs(fake)).toEqual([['7-10', 100, 8]]);
    await updateSet(fake.client, USER, session.id!, set.id!, { isWarmup: true });
    expect(prs(fake)).toEqual([]);
  });

  test('se permite en una terminada, no en una descartada ni ajena', async () => {
    const fake = setup();
    const session = await start(fake);
    const set = await save(fake, session.id!, 100, 5);
    await finishSession(fake.client, USER, session.id!, {});
    const fixed = await updateSet(fake.client, USER, session.id!, set.id!, {
      setType: 'failure',
      rir: 0,
    });
    expect(fixed).toMatchObject({ set_type: 'failure', rir: 0 });
    await expect(
      deleteSet(fake.client, OTHER, session.id!, set.id!),
    ).rejects.toMatchObject({ status: 404 });
    fake.tables.workout_sessions[0].status = 'abandoned';
    await expect(
      deleteSet(fake.client, USER, session.id!, set.id!),
    ).rejects.toMatchObject({ code: 'session_finished' });
    expect(fake.tables.sets).toHaveLength(1);
  });

  test('descartar deja abandoned con ended_at y conserva las series', async () => {
    const fake = setup();
    const session = await start(fake);
    await save(fake, session.id!, 100, 5);
    const done = await discardSession(fake.client, USER, session.id!);
    expect(done.status).toBe('abandoned');
    expect(done.ended_at).toBeTruthy();
    expect(fake.tables.sets).toHaveLength(1);
    expect(prs(fake)).toEqual([]);
  });

  test('repetir un descarte que se cortó quita el récord que quedó', async () => {
    const fake = setup();
    const session = await start(fake);
    await save(fake, session.id!, 100, 5);
    fake.tables.workout_sessions[0].status = 'abandoned';
    expect(prs(fake)).toEqual([['4-6', 100, 5]]);
    await discardSession(fake.client, USER, session.id!);
    expect(prs(fake)).toEqual([]);
  });

  test('validación: tipo de serie y correcciones con peso o reps 0', () => {
    const base = { exerciseId: SQUAT, setIndex: 0, weightKg: 1, reps: 1, clientId: id(1) };
    expect(setCreateSchema.parse(base).setType).toBe('normal');
    expect(setCreateSchema.safeParse({ ...base, setType: 'x' }).success).toBe(false);
    expect(setUpdateSchema.safeParse({}).success).toBe(false);
    expect(setUpdateSchema.safeParse({ weightKg: 0 }).success).toBe(false);
    expect(setUpdateSchema.safeParse({ reps: 0 }).success).toBe(false);
    expect(setUpdateSchema.safeParse({ rir: null }).success).toBe(true);
  });
});

describe('vez anterior', () => {
  test('por ejercicio, sin importar la plantilla, sin calentamiento ni descartadas', async () => {
    const fake = setup();
    const first = await start(fake, TEMPLATE);
    await save(fake, first.id!, 60, 5, { isWarmup: true });
    await save(fake, first.id!, 100, 5);
    await save(fake, first.id!, 100, 4);
    await finishSession(fake.client, USER, first.id!, {});
    const dropped = await start(fake);
    await save(fake, dropped.id!, 200, 1);
    await discardSession(fake.client, USER, dropped.id!);
    const free = await start(fake);
    await addSessionExercise(fake.client, USER, free.id!, SQUAT);
    const detail = await getSession(fake.client, USER, free.id!);
    expect(detail.previous[SQUAT].map((s) => [s.weightKg, s.reps])).toEqual([
      [100, 5],
      [100, 4],
    ]);
    expect(detail.lastSets[SQUAT]).toEqual({ weightKg: 100, reps: 4, rir: null });
  });

  test('una descarga no es la referencia para progresar', async () => {
    const fake = setup();
    const normal = await start(fake, TEMPLATE);
    await save(fake, normal.id!, 60, 10);
    await finishSession(fake.client, USER, normal.id!, {});
    const easy = await start(fake, TEMPLATE);
    for (const row of fake.tables.session_exercises) {
      if (row.session_id === easy.id && row.exercise_id === SQUAT) {
        row.planned_sets = [{ reps: 6, weightKg: null, pct: null, rir: 4, deload: true }];
      }
    }
    await save(fake, easy.id!, 60, 6);
    await finishSession(fake.client, USER, easy.id!, {});
    fake.tables.workout_sessions[0].started_at = '2026-01-01T00:00:00Z';
    fake.tables.workout_sessions[1].started_at = '2026-01-08T00:00:00Z';
    const next = await start(fake);
    await addSessionExercise(fake.client, USER, next.id!, SQUAT);
    const detail = await getSession(fake.client, USER, next.id!);
    expect(detail.previous[SQUAT].map((s) => [s.weightKg, s.reps])).toEqual([[60, 10]]);
  });

  test('los intentos de una competencia no son la vez anterior: son máximos', async () => {
    const fake = setup();
    const work = await start(fake, TEMPLATE);
    await save(fake, work.id!, 140, 5);
    await finishSession(fake.client, USER, work.id!, {});
    const meet = await start(fake);
    await save(fake, meet.id!, 182.5, 1);
    await finishSession(fake.client, USER, meet.id!, {});
    fake.tables.workout_sessions[0].started_at = '2026-01-01T00:00:00Z';
    Object.assign(fake.tables.workout_sessions[1], {
      started_at: '2026-01-08T00:00:00Z',
      notes: 'Competencia. Sentadilla: 182.5 válido. Total: 182.5 kg.',
    });
    const next = await start(fake);
    await addSessionExercise(fake.client, USER, next.id!, SQUAT);
    const detail = await getSession(fake.client, USER, next.id!);
    expect(detail.previous[SQUAT].map((s) => [s.weightKg, s.reps])).toEqual([[140, 5]]);
  });

  test('las series de un ejercicio fuera de la lista no se ocultan', async () => {
    const fake = setup();
    const session = await start(fake);
    await save(fake, session.id!, 100, 5);
    expect(await ids(fake, session.id!)).toEqual([SQUAT]);
  });
});

describe('suggestNext', () => {
  const target = { repMin: 6, repMax: 10, rir: 2 };
  const sets = (weightKg: number, ...reps: number[]) =>
    reps.map((r) => ({ weightKg, reps: r, rir: 2 as number | null }));
  const next = (previous: ReturnType<typeof sets>, equipment = ['barra'], name = 'Press') => {
    const s = suggestNext({ previous, target, equipment, name });
    return s && [s.weightKg, s.reps];
  };

  test('tope del rango: sube según el equipo y vuelve a repMin', () => {
    expect(next(sets(100, 10, 10))).toEqual([102.5, 6]);
    expect(next(sets(100, 10), ['barra'], 'Peso muerto rumano')).toEqual([105, 6]);
    expect(next(sets(20, 10), ['mancuernas'])).toEqual([22, 6]);
    expect(next([{ weightKg: 100, reps: 10, rir: null }])).toEqual([102.5, 6]);
  });

  test('tope del rango sin RIR suficiente: se repite', () => {
    expect(next([{ weightKg: 100, reps: 10, rir: 1 }])).toEqual([100, 10]);
  });

  test('si dejó ese peso por uno menor al venir lento, todavía no sube', () => {
    const after = (left: number | null, ...previous: ReturnType<typeof sets>) =>
      suggestNext({ previous, target, equipment: ['barra'], name: 'Press', left })?.weightKg;
    const badDay = [...sets(100, 10), ...sets(95, 10, 10)];
    expect(after(100, ...badDay)).toBe(100);
    // Quien baja por su cuenta (respaldo, pirámide, cansancio) sigue como siempre.
    expect(after(null, ...badDay)).toBe(102.5);
    // Lo recordado de otra vez no estorba: ya las hizo todas, o ya va en otro peso.
    expect(after(100, ...sets(100, 10, 10, 10))).toBe(102.5);
    expect(after(97.5, ...badDay)).toBe(102.5);
  });

  test('dentro del rango: una rep más', () => {
    expect(next(sets(100, 8, 7))).toEqual([100, 8]);
  });

  test('por debajo o al fallo: repite; con más de 10 % por debajo, baja 5 %', () => {
    expect(next(sets(100, 8, 6, 8).map((s) => ({ ...s, rir: 0 })))).toEqual([100, 6]);
    expect(next(sets(100, 5))).toEqual([95, 6]);
    expect(next(sets(12, 3))).toEqual([10, 6]);
    expect(next(sets(2, 3))).toEqual([2, 6]);
  });

  test('si llegó al fallo, baja aunque el peso sea ligero', () => {
    const range = { repMin: 6, repMax: 8, rir: 2 };
    const s = suggestNext({
      previous: [{ weightKg: 20, reps: 5, rir: 0 }],
      target: range,
      equipment: ['barra'],
    });
    expect(s?.weightKg).toBe(17.5);
  });

  test('con lastre no sabe cuánto pesa el cuerpo: baja el escalón de siempre', () => {
    const s = suggestNext({
      previous: sets(10, 3),
      target,
      equipment: ['barra dominadas'],
      bodyweight: true,
    });
    expect(s?.weightKg).toBe(7.5);
  });

  test('las mancuernas ligeras van de kilo en kilo', () => {
    expect(next(sets(10, 4), ['mancuernas'])).toEqual([9, 6]);
    expect(next(sets(15, 3), ['mancuernas'])).toEqual([12.5, 6]);
    expect(next(sets(5, 10), ['mancuernas'])).toEqual([6, 6]);
  });

  test('si subir es un salto enorme, primero suma repeticiones', () => {
    // De 5 a 7.5 kg en polea hay un 50 %.
    expect(next(sets(5, 10), ['polea'])).toEqual([5, 11]);
    expect(next(sets(5, 17), ['polea'])).toEqual([7.5, 6]);
  });

  test('sentadilla ligera: 2.5 kg si 5 son demasiados', () => {
    const fives = { repMin: 5, repMax: 5, rir: 2 };
    const squat = (weightKg: number) =>
      suggestNext({
        previous: sets(weightKg, 5, 5, 5),
        target: fives,
        equipment: ['barra'],
        name: 'Sentadilla trasera con barra',
      })?.weightKg;
    expect(squat(40)).toBe(42.5);
    expect(squat(100)).toBe(105);
  });

  test('ignora dropsets y sin historial u objetivo es null', () => {
    expect(
      next([...sets(100, 8), { weightKg: 140, reps: 2, rir: 0, setType: 'drop' } as never]),
    ).toEqual([100, 9]);
    expect(next([])).toBeNull();
    expect(
      suggestNext({ previous: sets(100, 8), target: {}, equipment: [] }),
    ).toBeNull();
  });
});

describe('suggestNext con pesos ligeros', () => {
  const target = { repMin: 6, repMax: 10, rir: 2 };
  const next = (weightKg: number) =>
    suggestNext({
      previous: [{ weightKg, reps: 4, rir: 2 }],
      target,
      equipment: ['barra'],
    })?.weightKg;

  test('5 kg con 4 reps: bajar a 2.5 quedaría muy fácil, se repite', () => {
    expect(next(5)).toBe(5);
  });

  test('20 kg con 4 reps: baja a 17.5 sin pasarse del rango', () => {
    expect(next(20)).toBe(17.5);
  });
});

describe('warmupPlan', () => {
  test('rampa redondeada hacia abajo', () => {
    expect(warmupPlan(103)).toEqual([
      { weightKg: 20, reps: 10 },
      { weightKg: 40, reps: 5 },
      { weightKg: 60, reps: 3 },
      { weightKg: 80, reps: 2 },
    ]);
  });

  test('sin pesos repetidos y vacío hasta 1.5 barras', () => {
    expect(warmupPlan(30)).toEqual([]);
    expect(warmupPlan(Number.NaN)).toEqual([]);
    expect(warmupPlan(32.5).map((s) => s.weightKg)).toEqual([20, 25]);
  });
});

describe('series sin lastre', () => {
  const base = {
    exerciseId: crypto.randomUUID(),
    setIndex: 0,
    weightKg: 0,
    reps: 10,
    clientId: crypto.randomUUID(),
  };

  test('0 kg solo se admite en ejercicios que se hacen sin carga', () => {
    expect(setCreateSchema.safeParse(base).success).toBe(false);
    expect(setCreateSchema.safeParse({ ...base, bodyweight: true }).success).toBe(true);
    expect(setUpdateSchema.safeParse({ weightKg: 0, bodyweight: true }).success).toBe(true);
    expect(setUpdateSchema.safeParse({ bodyweight: true }).success).toBe(false);
  });

  test('el equipo decide: dominadas sí, press de banca no', () => {
    expect(allowsNoLoad(['barra dominadas'])).toBe(true);
    expect(allowsNoLoad(['peso corporal'])).toBe(true);
    expect(allowsNoLoad(['barra', 'banca'])).toBe(false);
    expect(allowsNoLoad([])).toBe(false);
    expect(loadText(0)).toBe('sin lastre');
  });

  test('sin conexión, una serie sin lastre no cuenta como vacía', () => {
    const change = {
      entity: 'sets' as const,
      clientId: base.clientId,
      operation: 'create' as const,
      updatedAt: '2026-12-23T00:00:00.000Z',
      payload: { weightKg: 0, reps: 10 } as Record<string, unknown>,
    };
    expect(isEmptyChange(change)).toBe(true);
    change.payload.bodyweight = true;
    expect(isEmptyChange(change)).toBe(false);
  });
});
