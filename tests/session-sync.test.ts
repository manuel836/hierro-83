/** Igualar un entreno con lo que trae el teléfono (modo gimnasio). */
import { describe, expect, test, vi } from 'vitest';
import type { DbClient } from '../lib/db/client';
import type { SessionUpload, SetUpload } from '../lib/sessions/contract';
import { syncSession } from '../lib/sessions/sync';
import { sessionUploadSchema } from '../lib/validation/session-sync';
import { fakeDb, type Row } from './fake-db';

const USER = '11111111-1111-4111-8111-111111111111';
const OTHER = '22222222-2222-4222-8222-222222222222';
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const SQUAT = id(1);
const PRESS = id(2);
const SESSION = id(100);
const TEMPLATE = id(200);
const START = '2026-12-20T17:00:00.000Z';
const END = '2026-12-20T18:00:00.000Z';

function setup(seed: Record<string, Row[]> = {}) {
  const db = fakeDb(
    {
      exercises: [
        { id: SQUAT, name: 'Sentadilla' },
        { id: PRESS, name: 'Press de banca' },
      ],
      workout_templates: [{ id: TEMPLATE, user_id: USER, name: 'Pierna' }],
      ...seed,
    },
    USER,
  );
  return { client: db.client as unknown as DbClient, tables: db.tables };
}

const set = (n: number, over: Partial<SetUpload> = {}): SetUpload => ({
  clientId: id(300 + n),
  exerciseId: SQUAT,
  setIndex: n,
  side: 'both',
  weightKg: 100,
  reps: 5,
  rir: 2,
  isWarmup: false,
  setType: 'normal',
  notes: '',
  bodyweight: false,
  createdAt: '2026-12-20T17:10:00.000Z',
  updatedAt: '2026-12-20T17:10:00.000Z',
  ...over,
});

const start: NonNullable<SessionUpload['start']> = {
  templateId: TEMPLATE,
  programDayId: null,
  startedAt: START,
  exercises: [
    { exercise_id: SQUAT, position: 0, target_sets: 3 },
    { exercise_id: PRESS, position: 1 },
  ],
};

const upload = (over: Partial<SessionUpload> = {}): SessionUpload => ({
  start: null,
  sets: [],
  removed: [],
  status: null,
  feedback: null,
  ...over,
});

const whole = upload({
  start,
  sets: [set(0), set(1, { weightKg: 110 })],
  status: { to: 'completed', at: END },
  feedback: { effort: 'right', energy: 'good', pain: null },
});

/** La siguiente operación `method` sobre `table` falla con ese código. */
function failOnce(client: DbClient, table: string, method: string, code: string) {
  let done = false;
  return {
    from: (name: string) => {
      const query = client.from(name) as unknown as Record<string, unknown>;
      if (name === table && !done) {
        const real = query[method] as (...args: unknown[]) => unknown;
        query[method] = (...args: unknown[]) => {
          if (done) return real(...args);
          done = true;
          return Promise.resolve({ data: null, error: { code } });
        };
      }
      return query;
    },
  } as unknown as DbClient;
}

/** Lo guardado, sin los sellos que cambian al repetir. */
const saved = (tables: Record<string, Row[]>) =>
  JSON.parse(
    JSON.stringify(tables, (key, value) =>
      key === 'updated_at' || key === 'id' || key === 'achieved_at' ? undefined : value,
    ),
  );

describe('igualar un entreno', () => {
  test('uno hecho sin señal se crea, termina y guarda en una sola petición', async () => {
    const { client, tables } = setup();
    const session = await syncSession(client, USER, SESSION, whole);
    expect(session).toMatchObject({
      id: SESSION,
      client_id: SESSION,
      status: 'completed',
      template_id: TEMPLATE,
      started_at: START,
      ended_at: END,
    });
    expect(session.sets.map((s) => s.weight_kg)).toEqual([100, 110]);
    expect(session.exercises.map((e) => e.exercise_id)).toEqual([SQUAT, PRESS]);
    expect(tables.personal_records).toMatchObject([{ weight_kg: 110, session_id: SESSION }]);
    expect(tables.session_feedback).toMatchObject([{ session_id: SESSION, user_id: USER }]);
  });

  test('repetir la misma petición deja lo mismo', async () => {
    const { client, tables } = setup();
    await syncSession(client, USER, SESSION, whole);
    const first = saved(tables);
    await syncSession(client, USER, SESSION, whole);
    expect(saved(tables)).toEqual(first);
  });

  test('si se cortó antes de copiar los ejercicios, el reintento los copia', async () => {
    const { client, tables } = setup();
    const cut = failOnce(client, 'session_exercises', 'upsert', 'XX000');
    vi.spyOn(console, 'error').mockImplementation(() => {});
    await expect(syncSession(cut, USER, SESSION, whole)).rejects.toMatchObject({ status: 500 });
    expect(tables.workout_sessions).toHaveLength(1);
    const session = await syncSession(client, USER, SESSION, whole);
    expect(session.exercises).toHaveLength(2);
    expect(session.sets).toHaveLength(2);
    vi.restoreAllMocks();
  });

  test('un ejercicio y una rutina que ya no existen no detienen el entreno', async () => {
    const { client } = setup();
    const session = await syncSession(
      client,
      USER,
      SESSION,
      upload({
        start: {
          ...start,
          templateId: id(999),
          programDayId: id(998),
          exercises: [...start.exercises, { exercise_id: id(9), position: 2 }],
        },
      }),
    );
    expect(session.template_id).toBeNull();
    expect(session.program_day_id).toBeNull();
    expect(session.exercises.map((e) => e.exercise_id)).toEqual([SQUAT, PRESS]);
  });

  test('una serie de un ejercicio que ya no existe se rechaza, no se omite', async () => {
    const { client } = setup();
    await expect(
      syncSession(client, USER, SESSION, upload({ start, sets: [set(0, { exerciseId: id(9) })] })),
    ).rejects.toMatchObject({ status: 409, code: 'exercise_missing' });
  });

  test('corrige una serie, borra otra y rehace el récord', async () => {
    const { client, tables } = setup();
    await syncSession(client, USER, SESSION, upload({ start, sets: [set(0), set(1, { weightKg: 110 })] }));
    const session = await syncSession(
      client,
      USER,
      SESSION,
      upload({
        sets: [set(0, { weightKg: 105, updatedAt: '2026-12-20T17:20:00.000Z' })],
        removed: [set(1).clientId],
      }),
    );
    expect(session.sets.map((s) => s.weight_kg)).toEqual([105]);
    expect(tables.personal_records).toMatchObject([{ weight_kg: 105 }]);
  });

  test('una versión más vieja no pisa la del servidor', async () => {
    const { client } = setup();
    await syncSession(
      client,
      USER,
      SESSION,
      upload({ start, sets: [set(0, { weightKg: 120, updatedAt: '2026-12-20T17:30:00.000Z' })] }),
    );
    const session = await syncSession(client, USER, SESSION, upload({ sets: [set(0)] }));
    expect(session.sets[0].weight_kg).toBe(120);
  });

  test('no toca una serie de otro entreno', async () => {
    const foreign = {
      id: 'x',
      client_id: set(0).clientId,
      session_id: id(101),
      user_id: USER,
      exercise_id: SQUAT,
      set_index: 0,
      weight_kg: 60,
      reps: 8,
      updated_at: START,
    };
    const { client, tables } = setup({ sets: [foreign] });
    await syncSession(client, USER, SESSION, upload({ start, sets: [set(0)] }));
    await syncSession(client, USER, SESSION, upload({ removed: [set(0).clientId] }));
    expect(tables.sets).toEqual([foreign]);
  });

  test('con otro entreno abierto contesta 409 y no crea nada', async () => {
    const open = { id: id(101), user_id: USER, status: 'paused', started_at: START };
    const { client, tables } = setup({ workout_sessions: [open] });
    await expect(syncSession(client, USER, SESSION, upload({ start }))).rejects.toMatchObject({
      status: 409,
      code: 'active_session_exists',
      details: { sessionId: id(101) },
    });
    expect(tables.workout_sessions).toHaveLength(1);
    // Ya terminado, sí sube aunque haya otro abierto.
    await syncSession(client, USER, SESSION, whole);
    expect(tables.workout_sessions).toHaveLength(2);
  });

  test('si otra petición creó el entreno primero, sigue con ese', async () => {
    const { client, tables } = setup();
    const real = client.from('workout_sessions') as unknown as { insert: (row: Row) => PromiseLike<unknown> };
    let raced = false;
    const racing = {
      from: (name: string) => {
        const query = client.from(name) as unknown as Record<string, unknown>;
        if (name === 'workout_sessions' && !raced) {
          query.insert = (row: Row) => {
            raced = true;
            return Promise.resolve(real.insert(row)).then(() => ({ error: { code: '23505' } }));
          };
        }
        return query;
      },
    } as unknown as DbClient;
    const session = await syncSession(racing, USER, SESSION, whole);
    expect(tables.workout_sessions).toHaveLength(1);
    expect(session.sets).toHaveLength(2);
  });

  test('si lo que chocó es el entreno activo de otro dispositivo, 409', async () => {
    const { client, tables } = setup();
    const racing = {
      from: (name: string) => {
        const query = client.from(name) as unknown as Record<string, unknown>;
        if (name === 'workout_sessions') {
          query.insert = () => {
            tables.workout_sessions = [{ id: id(101), user_id: USER, status: 'active' }];
            return Promise.resolve({ error: { code: '23505' } });
          };
        }
        return query;
      },
    } as unknown as DbClient;
    await expect(syncSession(racing, USER, SESSION, upload({ start }))).rejects.toMatchObject({
      code: 'active_session_exists',
      details: { sessionId: id(101) },
    });
  });

  test('pausa y reanuda sin poner hora de fin', async () => {
    const { client } = setup();
    const paused = await syncSession(
      client,
      USER,
      SESSION,
      upload({ start, status: { to: 'paused', at: END } }),
    );
    expect(paused).toMatchObject({ status: 'paused', ended_at: null });
    const active = await syncSession(client, USER, SESSION, upload({ status: { to: 'active', at: END } }));
    expect(active).toMatchObject({ status: 'active', ended_at: null });
  });

  test('uno terminado no se reabre ni cambia su hora de fin', async () => {
    const { client } = setup();
    await syncSession(client, USER, SESSION, whole);
    const session = await syncSession(
      client,
      USER,
      SESSION,
      upload({ status: { to: 'active', at: '2026-12-20T19:00:00.000Z' } }),
    );
    expect(session).toMatchObject({ status: 'completed', ended_at: END });
  });

  test('al descartar se quitan sus récords y ya no cambian sus series', async () => {
    const { client, tables } = setup();
    await syncSession(client, USER, SESSION, upload({ start, sets: [set(0)] }));
    expect(tables.personal_records).toHaveLength(1);
    await syncSession(client, USER, SESSION, upload({ status: { to: 'abandoned', at: END } }));
    expect(tables.personal_records).toHaveLength(0);
    const session = await syncSession(
      client,
      USER,
      SESSION,
      upload({ sets: [set(1)], removed: [set(0).clientId] }),
    );
    expect(session.sets.map((s) => s.client_id)).toEqual([set(0).clientId]);
  });

  test('las fechas del futuro quedan en ahora y el fin nunca antes del inicio', async () => {
    const { client, tables } = setup();
    const future = '2027-12-20T17:00:00.000Z';
    const before = new Date().toISOString();
    const session = await syncSession(
      client,
      USER,
      SESSION,
      upload({
        start: { ...start, startedAt: future },
        sets: [set(0, { createdAt: future, updatedAt: future })],
        status: { to: 'completed', at: START },
      }),
    );
    const after = new Date().toISOString();
    for (const date of [session.started_at, tables.sets[0].created_at, tables.sets[0].updated_at]) {
      expect(String(date) >= before && String(date) <= after).toBe(true);
    }
    expect(session.ended_at).toBe(session.started_at);
  });

  test('sin start, un entreno que no existe o es de otra persona es 404', async () => {
    const { client } = setup({
      workout_sessions: [{ id: SESSION, user_id: OTHER, status: 'active', started_at: START }],
    });
    await expect(syncSession(client, USER, SESSION, upload())).rejects.toMatchObject({
      status: 404,
      code: 'session_not_found',
    });
  });
});

describe('cuerpo de la petición', () => {
  test('lo que falta se toma como vacío', () => {
    expect(sessionUploadSchema.parse({})).toEqual(upload());
  });

  test('acepta lo que manda el teléfono', () => {
    expect(sessionUploadSchema.safeParse(whole).success).toBe(true);
  });

  test.each([
    ['serie sin repeticiones', { sets: [set(0, { reps: 0 })] }],
    ['serie sin peso y con carga', { sets: [set(0, { weightKg: 0 })] }],
    ['fecha sin zona', { sets: [set(0, { updatedAt: '2026-12-20T17:10:00' })] }],
    ['demasiadas series', { sets: Array.from({ length: 301 }, (_, n) => set(n)) }],
    ['demasiadas borradas', { removed: Array.from({ length: 301 }, (_, n) => id(n)) }],
    [
      'demasiados ejercicios',
      { start: { ...start, exercises: Array.from({ length: 41 }, (_, n) => ({ exercise_id: id(n), position: n })) } },
    ],
    [
      'un objetivo que la base no admite',
      { start: { ...start, exercises: [{ exercise_id: SQUAT, position: 0, target_sets: 21 }] } },
    ],
    ['un estado desconocido', { status: { to: 'deleted', at: END } }],
  ])('rechaza %s', (_, body) => {
    expect(sessionUploadSchema.safeParse(body).success).toBe(false);
  });
});
