/** La libreta: el entreno vive en el teléfono y se sube después (lib/sessions/workbook.ts). */
import * as fc from 'fast-check';
import { beforeEach, describe, expect, test } from 'vitest';
import type { DbClient } from '../lib/db/client';
import { ApiError, getSession, type SessionDetail, type SetRow } from '../lib/sessions/store';
import { syncSession } from '../lib/sessions/sync';
import { Workbook } from '../lib/sessions/workbook';
import { sessionUploadSchema } from '../lib/validation/session-sync';
import { fakeDb, type Row } from './fake-db';

const USER = '11111111-1111-4111-8111-111111111111';
const SQUAT = '00000000-0000-4000-8000-0000000000a1';
const BENCH = '00000000-0000-4000-8000-0000000000a2';
const ID = '00000000-0000-4000-8000-0000000000b1';
const OTHER = '00000000-0000-4000-8000-0000000000b2';
const START = '2026-01-10T18:00:00.000Z';

/** Cómo falla la red: antes de llegar, después de guardar, o el servidor se cae. */
type Fault = 'ok' | 'before' | 'after' | 'down';

let box: Map<string, string>;
let tables: Record<string, Row[]>;
let client: DbClient;
let faults: Fault[];
let calls: string[];
/** Se cumple al responder: deja anotar algo mientras la petición va en camino. */
let onTheWay: (() => void) | null;

const storage = {
  getItem: (key: string) => box.get(key) ?? null,
  setItem: (key: string, value: string) => void box.set(key, value),
};
const json = (body: object, status = 200) => new Response(JSON.stringify(body), { status });

/** Las rutas de verdad, sobre la base falsa. */
const fetcher = (async (url: string, init?: RequestInit) => {
  const fault = faults.shift() ?? 'ok';
  const [, , , id, action] = url.split('/');
  calls.push(action ?? 'get');
  await Promise.resolve();
  if (fault === 'before') throw new TypeError('sin red');
  if (fault === 'down') return json({ error: 'server_error' }, 500);
  let response: Response;
  try {
    if (action === 'sync') {
      const input = sessionUploadSchema.safeParse(JSON.parse(String(init?.body)));
      response = input.success
        ? json({ session: await syncSession(client, USER, id, input.data) })
        : json({ error: 'invalid_input' }, 400);
    } else {
      response = json({ session: await getSession(client, USER, id) });
    }
  } catch (error) {
    if (!(error instanceof ApiError)) throw error;
    response = json({ error: error.code, ...error.details }, error.status);
  }
  onTheWay?.();
  if (fault === 'after') throw new TypeError('se cortó la respuesta');
  return response;
}) as typeof fetch;

const open = () => new Workbook(storage, fetcher);
const exercise = (exercise_id: string, position: number) => ({ exercise_id, position, planned_sets: [] });

function session(patch: Partial<SessionDetail> = {}): SessionDetail {
  return {
    id: ID,
    client_id: ID,
    user_id: '',
    started_at: START,
    ended_at: null,
    status: 'active',
    sets: [],
    exercises: [exercise(SQUAT, 0), exercise(BENCH, 1)],
    previous: {},
    lastSets: {},
    ...patch,
  };
}

const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const set = (n: number, weight_kg: number, reps = 5): SetRow => ({
  client_id: uuid(n),
  session_id: ID,
  user_id: '',
  exercise_id: SQUAT,
  set_index: n,
  side: 'both',
  weight_kg,
  reps,
  rir: null,
  is_warmup: false,
  set_type: 'normal',
  notes: '',
});

/** Lo que quedó arriba, «peso×reps» por serie. */
const above = () =>
  (tables.sets ?? []).map((row) => `${Number(row.weight_kg)}×${row.reps}`).sort();
const seen = (book: Workbook) =>
  (book.get(ID)?.session.sets ?? []).map((one) => `${one.weight_kg}×${one.reps}`).sort();
const row = () => tables.workout_sessions.find(({ id }) => id === ID);

/** Uno que ya existe en el servidor, abierto. */
function onServer(status = 'active') {
  tables.workout_sessions.push({
    id: ID, client_id: ID, user_id: USER, started_at: START, status, survey_pre: {}, survey_post: {},
  });
}

beforeEach(() => {
  box = new Map();
  const fake = fakeDb(
    {
      workout_sessions: [],
      sets: [],
      session_exercises: [],
      exercises: [SQUAT, BENCH].map((id) => ({ id, name: id, equipment: ['barra'], unilateral: false })),
      personal_records: [],
    },
    USER,
  );
  ({ tables } = fake);
  client = fake.client as unknown as DbClient;
  faults = [];
  calls = [];
  onTheWay = null;
});

describe('guardar primero aquí', () => {
  test('una serie se ve en el acto, antes de que el servidor conteste', async () => {
    onServer();
    const book = open();
    const { session: base } = await book.load(ID);
    const saving = book.edit(base!, { set: set(1, 100) });
    expect(seen(book)).toEqual(['100×5']);
    expect(book.waiting()).toBe(1);
    expect((await saving).state).toBe('saved');
    expect(above()).toEqual(['100×5']);
    expect(book.waiting()).toBe(0);
  });

  test('sin señal espera, sobrevive a cerrar la app y sube una sola vez', async () => {
    faults = ['before', 'before'];
    const book = open();
    book.begin(session());
    expect((await book.edit(session(), { set: set(1, 100) })).state).toBe('waiting');
    // iOS cerró la app: otra libreta sobre lo mismo guardado.
    const again = open();
    expect(again.open()?.session.id).toBe(ID);
    expect(seen(again)).toEqual(['100×5']);
    await again.edit(again.get(ID)!.session, { set: set(2, 105) });
    expect(await again.push()).toBe('saved');
    expect(above()).toEqual(['100×5', '105×5']);
    expect(row()).toMatchObject({ status: 'active', started_at: START });
    expect(tables.session_exercises).toHaveLength(2);
  });

  test('la respuesta se pierde después de guardar: al reintentar no duplica', async () => {
    faults = ['after'];
    const book = open();
    book.begin(session());
    expect((await book.edit(session(), { set: set(1, 100) })).state).toBe('waiting');
    expect(above()).toEqual(['100×5']);
    expect(await book.push()).toBe('saved');
    expect(above()).toEqual(['100×5']);
    expect(tables.workout_sessions).toHaveLength(1);
  });
});

describe('mientras sube', () => {
  test('corregir una serie en camino: gana lo último', async () => {
    onServer();
    const book = open();
    const base = (await book.load(ID)).session!;
    onTheWay = () => {
      onTheWay = null;
      const now = book.get(ID)!.session;
      void book.edit(now, { set: { ...now.sets[0], weight_kg: 102.5 } });
    };
    await book.edit(base, { set: set(1, 100) });
    expect(await book.push()).toBe('saved');
    expect(seen(book)).toEqual(['102.5×5']);
    expect(above()).toEqual(['102.5×5']);
  });

  test('borrar una serie en camino: no reaparece, ni arriba ni aquí', async () => {
    onServer();
    const book = open();
    const base = (await book.load(ID)).session!;
    onTheWay = () => {
      onTheWay = null;
      void book.edit(book.get(ID)!.session, { remove: uuid(1) });
    };
    await book.edit(base, { set: set(1, 100) });
    expect(await book.push()).toBe('saved');
    expect(seen(book)).toEqual([]);
    expect(above()).toEqual([]);
  });

  test('una petición lenta que revive una serie borrada: se vuelve a borrar', async () => {
    onServer();
    const book = open();
    const base = (await book.load(ID)).session!;
    await book.edit(base, { set: set(1, 100) });
    const late = { ...tables.sets[0] };
    await book.edit(book.get(ID)!.session, { remove: uuid(1) });
    tables.sets.push(late);
    const { session: after } = await book.load(ID);
    expect(after?.sets).toEqual([]);
    expect(above()).toEqual([]);
  });

  test('muchas series seguidas no son una petición por cada una', async () => {
    onServer();
    const book = open();
    const base = (await book.load(ID)).session!;
    calls = [];
    await Promise.all(
      Array.from({ length: 8 }, (_, n) => book.edit(book.get(ID)?.session ?? base, { set: set(n, 100 + n) })),
    );
    expect(above()).toHaveLength(8);
    expect(calls.length).toBeLessThanOrEqual(2);
  });
});

describe('lo que puede salir mal', () => {
  test('otro entreno abierto en la cuenta: este se queda aquí y sube al terminarlo', async () => {
    tables.workout_sessions.push({ id: OTHER, client_id: OTHER, user_id: USER, started_at: START, status: 'active' });
    const book = open();
    book.begin(session());
    expect((await book.edit(session(), { set: set(1, 100) })).state).toBe('blocked');
    expect(seen(book)).toEqual(['100×5']);
    const done = await book.edit(book.get(ID)!.session, { status: 'completed', at: '2026-01-10T19:00:00.000Z' });
    expect(done.state).toBe('saved');
    expect(row()).toMatchObject({ status: 'completed', ended_at: '2026-01-10T19:00:00.000Z' });
    expect(tables.workout_sessions.find(({ id }) => id === OTHER)).toMatchObject({ status: 'active' });
  });

  test('terminado y subido sale del teléfono, y lo que se devuelve es lo del servidor', async () => {
    const book = open();
    book.begin(session());
    await book.edit(session(), { set: set(1, 100) });
    const done = await book.edit(book.get(ID)!.session, { status: 'completed', at: '2026-01-10T19:00:00.000Z' });
    expect(done).toMatchObject({ state: 'saved', session: { status: 'completed', user_id: USER } });
    expect(done.session?.sets).toMatchObject([{ weight_kg: 100, is_pr: true }]);
    expect(book.get(ID)).toBeNull();
    expect(book.open()).toBeNull();
  });

  test('rechazado por el servidor: se conserva y no estorba a los demás', async () => {
    const book = open();
    book.begin(session());
    // Pasa del máximo: la pantalla no lo deja, pero nunca debe perderse en silencio.
    expect((await book.edit(session(), { set: set(1, 5000) })).state).toBe('refused');
    book.begin(session({ id: OTHER, client_id: OTHER, started_at: '2026-01-11T18:00:00.000Z' }));
    await book.edit(book.get(OTHER)!.session, { status: 'completed', at: '2026-01-11T19:00:00.000Z' });
    expect(tables.workout_sessions).toMatchObject([{ id: OTHER, status: 'completed' }]);
    expect(seen(book)).toEqual(['5000×5']);
    expect(book.waiting()).toBeGreaterThan(0);
  });

  test('un ejercicio que ya no existe no se confunde con otro entreno abierto', async () => {
    const book = open();
    book.begin(session());
    tables.exercises.length = 0;
    expect((await book.edit(session(), { set: set(1, 100) })).state).toBe('refused');
    expect(seen(book)).toEqual(['100×5']);
  });

  test('si el servidor ya no lo tiene, se crea otra vez con todo', async () => {
    onServer();
    const book = open();
    const base = (await book.load(ID)).session!;
    await book.edit(base, { set: set(1, 100) });
    tables.workout_sessions.length = 0;
    tables.sets.length = 0;
    expect((await book.edit(book.get(ID)!.session, { set: set(2, 105) })).state).toBe('saved');
    expect(above()).toEqual(['100×5', '105×5']);
  });

  test('sale de la cuenta con la petición en camino: nada de una cae en la otra', async () => {
    box.set('h83-cuenta', 'una');
    onServer();
    const book = open();
    const base = (await book.load(ID)).session!;
    onTheWay = () => {
      onTheWay = null;
      box.clear();
      box.set('h83-cuenta', 'otra');
    };
    expect(await book.edit(base, { set: set(1, 100) })).toEqual({ state: 'signed-out', session: null });
    expect(book.all()).toEqual([]);
    expect([...box.keys()]).toEqual(['h83-cuenta']);
  });

  test('sin espacio en el teléfono y sin señal, avisa que se perdería al cerrar', async () => {
    const full = { ...storage, setItem: () => { throw new Error('lleno'); } };
    faults = ['before'];
    const book = new Workbook(full, fetcher);
    book.begin(session());
    expect((await book.edit(session(), { set: set(1, 100) })).state).toBe('unsafe');
    expect(seen(book)).toEqual(['100×5']);
  });

  test('sin copia y sin red no inventa nada; con copia, la muestra', async () => {
    faults = ['before'];
    expect(await open().load(ID)).toEqual({ state: 'waiting', session: null });
    onServer();
    await open().load(ID);
    faults = ['before'];
    expect(await open().load(ID)).toMatchObject({ state: 'waiting', session: { id: ID } });
  });
});

describe('lo que se cerró aquí', () => {
  const day = (patch: Partial<SessionDetail> = {}) => session({ program_day_id: 'dia', ...patch });
  const end = '2026-01-10T19:00:00.000Z';

  test('se recuerda al terminar, y también después de subirlo y de cerrar la app', async () => {
    faults = ['before', 'before'];
    const book = open();
    book.begin(session());
    expect(book.closed()).toEqual([]);
    await book.edit(day(), { status: 'paused', at: end });
    expect(book.closed()).toEqual([]);
    await book.edit(day(), { status: 'completed', at: end });
    const one = { id: ID, dayId: 'dia', startedAt: START, finished: true };
    expect(book.closed()).toEqual([one]);
    expect(await book.push()).toBe('saved');
    expect(book.all()).toEqual([]);
    expect(open().closed()).toEqual([one]);
    // La misma referencia mientras nada cambie: React la compara.
    expect(book.closed()).toBe(book.closed());
  });

  test('descartado se recuerda como tal, y si el día se reabre se olvida', async () => {
    const book = open();
    await book.edit(day(), { status: 'abandoned', at: end });
    expect(book.closed()).toMatchObject([{ id: ID, finished: false }]);
    book.forgetClosed([OTHER]);
    expect(book.closed()).toHaveLength(1);
    book.forgetClosed([ID]);
    expect(book.closed()).toEqual([]);
  });

  test('avisa una vez, cuando ya está arriba', async () => {
    onServer();
    faults = ['ok', 'before'];
    const book = open();
    let times = 0;
    const stop = book.onUploaded(() => (times += 1));
    const base = (await book.load(ID)).session!;
    await book.edit(base, { status: 'completed', at: end });
    expect(times).toBe(0);
    await book.push();
    expect(times).toBe(1);
    stop();
    await book.edit(book.get(ID)?.session ?? base, { status: 'completed', at: end });
    expect(times).toBe(1);
  });
});

type Step =
  | { do: 'save'; kg: number; reps: number }
  | { do: 'fix'; which: number; kg: number }
  | { do: 'remove'; which: number }
  | { do: 'pause' | 'finish' | 'close' | 'wait' };

test('haga lo que haga la persona y falle lo que falle la red, al final queda lo que ve', async () => {
  const step = fc.oneof(
    { weight: 5, arbitrary: fc.record({ do: fc.constant('save' as const), kg: fc.integer({ min: 1, max: 300 }), reps: fc.integer({ min: 1, max: 12 }) }) },
    { weight: 2, arbitrary: fc.record({ do: fc.constant('fix' as const), which: fc.nat(9), kg: fc.integer({ min: 1, max: 300 }) }) },
    { weight: 2, arbitrary: fc.record({ do: fc.constant('remove' as const), which: fc.nat(9) }) },
    { weight: 4, arbitrary: fc.record({ do: fc.constantFrom('pause' as const, 'finish' as const, 'close' as const, 'wait' as const) }) },
  );
  const network = fc.array(fc.constantFrom<Fault>('ok', 'before', 'after', 'down'), { maxLength: 14 });

  await fc.assert(
    fc.asyncProperty(fc.array(step, { minLength: 1, maxLength: 14 }), network, fc.boolean(), async (steps: Step[], failing, offline) => {
      box = new Map();
      for (const name of ['workout_sessions', 'sets', 'session_exercises', 'personal_records']) tables[name].length = 0;
      faults = offline ? [...failing] : [];
      let book = open();
      if (offline) book.begin(session());
      else {
        onServer();
        await book.load(ID);
        faults = [...failing];
      }
      // Lo que la persona cree que hay.
      const mine = new Map<string, string>();
      let status = 'active';
      let now = book.get(ID)!.session;
      const going: Promise<unknown>[] = [];
      const act = (change: Parameters<Workbook['edit']>[1]) => {
        now = book.get(ID)?.session ?? now;
        going.push(book.edit(now, change).then(({ session: after }) => { if (!book.get(ID) && after) now = after; }));
        now = book.get(ID)?.session ?? now;
      };
      for (const [n, one] of steps.entries()) {
        if (one.do === 'save') {
          act({ set: set(n, one.kg, one.reps) });
          mine.set(uuid(n), `${one.kg}×${one.reps}`);
        } else if (one.do === 'fix' || one.do === 'remove') {
          const id = [...mine.keys()][one.which];
          const old = (book.get(ID)?.session ?? now).sets.find((s) => s.client_id === id);
          if (!id || !old) continue;
          if (one.do === 'fix') {
            act({ set: { ...old, weight_kg: one.kg } });
            mine.set(id, `${one.kg}×${old.reps}`);
          } else {
            act({ remove: id });
            mine.delete(id);
          }
        } else if (one.do === 'wait') {
          await Promise.all(going.splice(0));
        } else if (one.do === 'close') {
          // Lo que iba en camino termina solo; la app abre de cero.
          await Promise.all(going.splice(0));
          book = open();
        } else if (status !== 'completed') {
          status = one.do === 'finish' ? 'completed' : status === 'paused' ? 'active' : 'paused';
          act({ status: status as 'active', at: new Date().toISOString() });
        }
      }
      await Promise.all(going);
      faults = [];
      expect(await open().push()).toBe('saved');
      expect(open().waiting()).toBe(0);
      expect(above()).toEqual([...mine.values()].sort());
      if (row()) expect(row()!.status).toBe(status);
      expect(tables.workout_sessions).toHaveLength(1);
    }),
    { numRuns: 250 },
  );
});
