/**
 * Tests de offline-first + sync (T8, el riesgo nº 1).
 *
 * TDD: estos tests se escribieron antes que la implementación.
 * La cola vive en Dexie (fake-indexeddb en node); el servidor
 * es un cliente de datos falso en memoria (patrón T1/T2/T3).
 *
 * Reglas duras:
 * - Un reintento con el mismo client_id nunca duplica.
 * - Una serie nunca se sobrescribe con un valor vacío, aunque
 *   el cambio vacío traiga un updated_at posterior.
 * - Última escritura gana por updated_at; un cambio más viejo
 *   es conflicto, no se aplica.
 * - Nunca se borra un registro local sin confirmar: en
 *   conflicto la fila local se conserva y se marca 'conflict'.
 *
 * Adaptación al plan (registrada, como en T3): el boceto del
 * plan usa clientId 'c1'; aquí el round-trip a servidor usa
 * uuid (la columna client_id es uuid en schema.sql) y 'c1'
 * solo se usa en el test de guardado local, que no toca red.
 */
import 'fake-indexeddb/auto';
import { describe, expect, test, beforeEach } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { db, localSyncQueue } from '../lib/db/dexie';
import {
  applyPulledChanges,
  drainQueue,
  isEmptyChange,
  pendingCount,
  forgetQueuedSet,
  pullChanges,
  pushChanges,
  saveFoodLogOffline,
  saveSetOffline,
  saveWeightLogOffline,
  type SyncChange,
  type SyncRemoteClient,
} from '../lib/sync/queue';

const ROOT = path.resolve(__dirname, '..');

const MANUEL_ID = '11111111-1111-4111-8111-111111111111';
const OTHER_ID = '22222222-2222-4222-8222-222222222222';
const SESSION_ID = '44444444-4444-4444-8444-444444444444';
const SQUAT_ID = '00000000-0000-4000-8000-000000000000';
const CHICKEN_ID = '11111111-1111-4111-8111-111111111111';

const C1 = '00000000-0000-4000-8000-0000000000c1';
const C2 = '00000000-0000-4000-8000-0000000000c2';
const C3 = '00000000-0000-4000-8000-0000000000c3';
const C4 = '00000000-0000-4000-8000-0000000000c4';
const C5 = '00000000-0000-4000-8000-0000000000c5';
const C6 = '00000000-0000-4000-8000-0000000000c6';
const C7 = '00000000-0000-4000-8000-0000000000c7';
const C8 = '00000000-0000-4000-8000-0000000000c8';
const C9 = '00000000-0000-4000-8000-0000000000c9';

const T1 = '2026-12-14T17:00:00.000Z';
const T2 = '2026-12-14T18:00:00.000Z';
const T3 = '2026-12-14T19:00:00.000Z';

type Row = Record<string, unknown>;

/**
 * Cliente de datos falso en memoria (patrón T3, recortado):
 * select/insert/update/delete con eq/in/order/limit/single
 * y thenable. En cada insert asigna `created_at` secuenciales
 * si la fila no lo trae; un campo explícito en la fila gana.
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
      if (op === 'delete') {
        const matched = rows.filter((r) => filters.every((f) => f(r)));
        tables[table] = rows.filter((r) => !filters.every((f) => f(r)));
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
    client: client as unknown as SyncRemoteClient,
    tables,
  };
}

function setChange(
  clientId: string,
  weightKg: number,
  reps = 5,
  updatedAt = T2,
): SyncChange {
  return {
    entity: 'sets',
    clientId,
    operation: 'create',
    payload: {
      sessionId: SESSION_ID,
      exerciseId: SQUAT_ID,
      setIndex: 0,
      side: 'both',
      weightKg,
      reps,
      rir: 2,
      isWarmup: false,
      notes: '',
    },
    updatedAt,
  };
}

beforeEach(async () => {
  await db.syncQueue.clear();
  await db.sets.clear();
  await db.foodLogs.clear();
  await db.weightLogs.clear();
  await db.sessions.clear();
  await db.checkIns.clear();
});

describe('guardado offline local (plan T8, paso 1a)', () => {
  test('serie offline se guarda local y queda pending', async () => {
    const saved = await saveSetOffline({
      clientId: 'c1',
      sessionId: SESSION_ID,
      exerciseId: SQUAT_ID,
      setIndex: 0,
      weightKg: 100,
      reps: 5,
      rir: 2,
    });
    expect(saved.syncState).toBe('pending');
    expect(saved.weightKg).toBe(100);
    expect(saved.clientId).toBe('c1');
    expect(await pendingCount()).toBe(1);
  });

  test('una serie borrada en el servidor sale de la cola y no reaparece', async () => {
    await saveSetOffline({ clientId: C1, weightKg: 100, reps: 5 });
    await saveSetOffline({ clientId: C2, weightKg: 90, reps: 5 });
    await forgetQueuedSet(C1);
    expect(await pendingCount()).toBe(1);
  });

  test('serie offline con peso 0 o reps 0 no se guarda ni se encola', async () => {
    await expect(
      saveSetOffline({
        clientId: C1,
        sessionId: SESSION_ID,
        exerciseId: SQUAT_ID,
        setIndex: 0,
        weightKg: 0,
        reps: 5,
      }),
    ).rejects.toThrow('invalid_set');
    await expect(
      saveSetOffline({
        clientId: C1,
        sessionId: SESSION_ID,
        exerciseId: SQUAT_ID,
        setIndex: 0,
        weightKg: 100,
        reps: 0,
      }),
    ).rejects.toThrow('invalid_set');
    expect(await pendingCount()).toBe(0);
    expect(await db.sets.count()).toBe(0);
  });
});

describe('push al reconectar sin duplicar (plan T8, paso 1a)', () => {
  test('serie offline se sincroniza al reconectar: applied 1, count 1', async () => {
    const fake = fakeDb(
      { workout_sessions: [], sets: [], food_logs: [], body_weight_logs: [] },
      MANUEL_ID,
    );
    await saveSetOffline({
      clientId: C1,
      sessionId: SESSION_ID,
      exerciseId: SQUAT_ID,
      setIndex: 0,
      weightKg: 100,
      reps: 5,
      rir: 2,
    });
    expect(await pendingCount()).toBe(1);
    const result = await drainQueue(fake.client, MANUEL_ID);
    expect(result.applied).toHaveLength(1);
    expect(result.conflicts).toHaveLength(0);
    expect(fake.tables.sets).toHaveLength(1);
    expect(fake.tables.sets[0].weight_kg).toBe(100);
    expect(await pendingCount()).toBe(0);
    const local = await db.sets.where('clientId').equals(C1).first();
    expect(local?.syncState).toBe('synced');
  });

  test('drenar la cola dos veces no duplica: la segunda no aplica nada', async () => {
    const fake = fakeDb(
      { workout_sessions: [], sets: [], food_logs: [], body_weight_logs: [] },
      MANUEL_ID,
    );
    await saveSetOffline({
      clientId: C1,
      sessionId: SESSION_ID,
      exerciseId: SQUAT_ID,
      setIndex: 0,
      weightKg: 100,
      reps: 5,
      rir: 2,
    });
    await drainQueue(fake.client, MANUEL_ID);
    const second = await drainQueue(fake.client, MANUEL_ID);
    expect(second.applied).toHaveLength(0);
    expect(fake.tables.sets).toHaveLength(1);
  });

  test('reintento con el mismo client_id no duplica (push directo)', async () => {
    const fake = fakeDb(
      { workout_sessions: [], sets: [], food_logs: [], body_weight_logs: [] },
      MANUEL_ID,
    );
    const change = setChange(C2, 100, 5, T2);
    const first = await pushChanges(fake.client, MANUEL_ID, [change]);
    expect(first.applied).toHaveLength(1);
    const second = await pushChanges(fake.client, MANUEL_ID, [change]);
    expect(second.applied).toHaveLength(1);
    expect(second.applied[0].deduped).toBe(true);
    expect(second.conflicts).toHaveLength(0);
    expect(fake.tables.sets).toHaveLength(1);
  });

  test('un usuario no sincroniza las series de otro', async () => {
    const fake = fakeDb(
      { workout_sessions: [], sets: [], food_logs: [], body_weight_logs: [] },
      MANUEL_ID,
    );
    await pushChanges(fake.client, MANUEL_ID, [setChange(C3, 100, 5, T2)]);
    expect(fake.tables.sets[0].user_id).toBe(MANUEL_ID);
    const other = await pullChanges(fake.client, OTHER_ID);
    expect(other).toHaveLength(0);
  });
});

describe('conflicto: una serie nunca se sobrescribe con un valor vacío (plan T8, paso 1b)', () => {
  test('push con weightKg 0 y updatedAt posterior: conflicto, peso 100 intacto', async () => {
    const fake = fakeDb(
      {
        workout_sessions: [],
        sets: [
          {
            id: 'server-set-1',
            client_id: C9,
            session_id: SESSION_ID,
            user_id: MANUEL_ID,
            exercise_id: SQUAT_ID,
            set_index: 0,
            side: 'both',
            weight_kg: 100,
            reps: 5,
            rir: 2,
            is_warmup: false,
            notes: '',
            created_at: T1,
            updated_at: T1,
          },
        ],
        food_logs: [],
        body_weight_logs: [],
      },
      MANUEL_ID,
    );
    const result = await pushChanges(fake.client, MANUEL_ID, [
      setChange(C9, 0, 5, T3),
    ]);
    expect(result.applied).toHaveLength(0);
    expect(result.conflicts).toHaveLength(1);
    expect(result.conflicts[0].reason).toBe('empty_value');
    expect(fake.tables.sets).toHaveLength(1);
    expect(fake.tables.sets[0].weight_kg).toBe(100);
  });

  test('isEmptyChange: peso 0, reps 0, porción 0 y peso corporal 0 son vacíos', () => {
    expect(isEmptyChange(setChange(C1, 0, 5, T2))).toBe(true);
    expect(isEmptyChange(setChange(C1, 100, 0, T2))).toBe(true);
    expect(isEmptyChange(setChange(C1, 100, 5, T2))).toBe(false);
    expect(
      isEmptyChange({
        entity: 'foodLogs',
        clientId: C1,
        operation: 'create',
        payload: { servings: 0 },
        updatedAt: T2,
      }),
    ).toBe(true);
    expect(
      isEmptyChange({
        entity: 'weightLogs',
        clientId: C1,
        operation: 'create',
        payload: { weightKg: 0 },
        updatedAt: T2,
      }),
    ).toBe(true);
    expect(
      isEmptyChange({
        entity: 'weightLogs',
        clientId: C1,
        operation: 'create',
        payload: { weightKg: 90 },
        updatedAt: T2,
      }),
    ).toBe(false);
  });

  test('en conflicto por vacío, la fila local se conserva y se marca conflict', async () => {
    const fake = fakeDb(
      {
        workout_sessions: [],
        sets: [
          {
            id: 'server-set-1',
            client_id: C9,
            session_id: SESSION_ID,
            user_id: MANUEL_ID,
            exercise_id: SQUAT_ID,
            set_index: 0,
            side: 'both',
            weight_kg: 100,
            reps: 5,
            rir: 2,
            is_warmup: false,
            notes: '',
            created_at: T1,
            updated_at: T1,
          },
        ],
        food_logs: [],
        body_weight_logs: [],
      },
      MANUEL_ID,
    );
    // Local: la misma serie, editada a 0 por error, en cola.
    await db.sets.add({
      clientId: C9,
      sessionId: SESSION_ID,
      exerciseId: SQUAT_ID,
      weightKg: 0,
      reps: 5,
      syncState: 'pending',
      createdAt: T2,
      updatedAt: T2,
    });
    await db.syncQueue.add({
      entity: 'sets',
      entityClientId: C9,
      operation: 'update',
      payload: JSON.stringify({
        sessionId: SESSION_ID,
        exerciseId: SQUAT_ID,
        setIndex: 0,
        side: 'both',
        weightKg: 0,
        reps: 5,
        rir: 2,
        isWarmup: false,
        notes: '',
      }),
      createdAt: T2,
    });
    const result = await drainQueue(fake.client, MANUEL_ID);
    expect(result.conflicts).toHaveLength(1);
    // La fila local NO se borra: se conserva y se marca conflict.
    const local = await db.sets.where('clientId').equals(C9).first();
    expect(local).toBeDefined();
    expect(local?.syncState).toBe('conflict');
    expect(local?.weightKg).toBe(0);
    expect(await pendingCount()).toBe(0);
    expect(fake.tables.sets[0].weight_kg).toBe(100);
  });
});

test('si la base falla, el cambio sigue en cola y no se pierde', async () => {
  const fake = fakeDb(
    { workout_sessions: [], sets: [], food_logs: [], body_weight_logs: [] },
    MANUEL_ID,
  );
  const before = await localSyncQueue.onlyLocalCount();
  await saveFoodLogOffline({
    clientId: '99999999-9999-4999-8999-999999999999',
    foodId: CHICKEN_ID,
    logDate: '2026-12-14',
    meal: 'comida',
    servings: 1,
    kcal: 156.4,
    proteinG: 31,
    carbsG: 0,
    fatG: 3.6,
  });
  const down = {
    ...fake.client,
    from: () => {
      throw new Error('base caída');
    },
  } as unknown as typeof fake.client;
  expect((await drainQueue(down, MANUEL_ID)).conflicts[0].reason).toBe(
    'server_error',
  );
  expect(await localSyncQueue.onlyLocalCount()).toBe(before + 1);
  expect((await drainQueue(fake.client, MANUEL_ID)).applied).toHaveLength(1);
  expect(await localSyncQueue.onlyLocalCount()).toBe(before);
});

describe('última escritura gana por updated_at', () => {
  test('cambio más nuevo actualiza, cambio más viejo es conflicto stale', async () => {
    const fake = fakeDb(
      { workout_sessions: [], sets: [], food_logs: [], body_weight_logs: [] },
      MANUEL_ID,
    );
    await pushChanges(fake.client, MANUEL_ID, [setChange(C4, 100, 5, T1)]);
    const newer = await pushChanges(fake.client, MANUEL_ID, [
      setChange(C4, 102.5, 5, T2),
    ]);
    expect(newer.applied).toHaveLength(1);
    expect(newer.conflicts).toHaveLength(0);
    expect(fake.tables.sets[0].weight_kg).toBe(102.5);
    const older = await pushChanges(fake.client, MANUEL_ID, [
      setChange(C4, 90, 5, T1),
    ]);
    expect(older.applied).toHaveLength(0);
    expect(older.conflicts).toHaveLength(1);
    expect(older.conflicts[0].reason).toBe('stale');
    expect(fake.tables.sets[0].weight_kg).toBe(102.5);
  });
});

describe('food logs y peso en la cola', () => {
  test('comida offline se sincroniza sin duplicar', async () => {
    const fake = fakeDb(
      { workout_sessions: [], sets: [], food_logs: [], body_weight_logs: [] },
      MANUEL_ID,
    );
    await saveFoodLogOffline({
      clientId: C5,
      foodId: CHICKEN_ID,
      logDate: '2026-12-14',
      meal: 'comida',
      servings: 2,
      kcal: 312.8,
      proteinG: 62,
      carbsG: 0,
      fatG: 7.2,
    });
    const result = await drainQueue(fake.client, MANUEL_ID);
    expect(result.applied).toHaveLength(1);
    expect(fake.tables.food_logs).toHaveLength(1);
    expect(fake.tables.food_logs[0].kcal).toBe(312.8);
    expect(await pendingCount()).toBe(0);
  });

  test('peso offline se sincroniza; segundo pesaje el mismo día actualiza', async () => {
    const fake = fakeDb(
      { workout_sessions: [], sets: [], food_logs: [], body_weight_logs: [] },
      MANUEL_ID,
    );
    await saveWeightLogOffline({
      clientId: C6,
      logDate: '2026-12-14',
      weightKg: 90,
    });
    await drainQueue(fake.client, MANUEL_ID);
    expect(fake.tables.body_weight_logs).toHaveLength(1);
    expect(fake.tables.body_weight_logs[0].weight_kg).toBe(90);
    await saveWeightLogOffline({
      clientId: C7,
      logDate: '2026-12-14',
      weightKg: 89.8,
    });
    const second = await drainQueue(fake.client, MANUEL_ID);
    expect(second.applied).toHaveLength(1);
    expect(fake.tables.body_weight_logs).toHaveLength(1);
    expect(fake.tables.body_weight_logs[0].weight_kg).toBe(89.8);
  });

  test('peso vacío en push es conflicto y no borra el peso del servidor', async () => {
    const fake = fakeDb(
      {
        workout_sessions: [],
        sets: [],
        food_logs: [],
        body_weight_logs: [
          {
            id: 'server-weight-1',
            user_id: MANUEL_ID,
            log_date: '2026-12-14',
            weight_kg: 90,
            source: 'manual',
            created_at: T1,
            updated_at: T1,
          },
        ],
      },
      MANUEL_ID,
    );
    const result = await pushChanges(fake.client, MANUEL_ID, [
      {
        entity: 'weightLogs',
        clientId: C8,
        operation: 'create',
        payload: { logDate: '2026-12-14', weightKg: 0, source: 'manual' },
        updatedAt: T3,
      },
    ]);
    expect(result.conflicts).toHaveLength(1);
    expect(result.conflicts[0].reason).toBe('empty_value');
    expect(fake.tables.body_weight_logs[0].weight_kg).toBe(90);
  });
});

describe('pullChanges', () => {
  test('devuelve solo los cambios posteriores a since, ordenados', async () => {
    const fake = fakeDb(
      {
        workout_sessions: [],
        sets: [
          {
            id: 's-old',
            client_id: C1,
            session_id: SESSION_ID,
            user_id: MANUEL_ID,
            exercise_id: SQUAT_ID,
            set_index: 0,
            side: 'both',
            weight_kg: 100,
            reps: 5,
            rir: 2,
            is_warmup: false,
            notes: '',
            created_at: T1,
            updated_at: T1,
          },
        ],
        food_logs: [
          {
            id: 'f-new',
            client_id: C2,
            user_id: MANUEL_ID,
            food_id: CHICKEN_ID,
            log_date: '2026-12-14',
            meal: 'comida',
            servings: 2,
            kcal: 312.8,
            protein_g: 62,
            carbs_g: 0,
            fat_g: 7.2,
            created_at: T2,
            updated_at: T2,
          },
        ],
        body_weight_logs: [],
      },
      MANUEL_ID,
    );
    const changes = await pullChanges(
      fake.client,
      MANUEL_ID,
      '2026-12-14T17:30:00.000Z',
    );
    expect(changes).toHaveLength(1);
    expect(changes[0].entity).toBe('foodLogs');
    expect(changes[0].clientId).toBe(C2);
  });

  test('sin since devuelve todo lo del usuario, nada de otro', async () => {
    const fake = fakeDb(
      {
        workout_sessions: [],
        sets: [
          {
            id: 's-1',
            client_id: C1,
            session_id: SESSION_ID,
            user_id: MANUEL_ID,
            exercise_id: SQUAT_ID,
            set_index: 0,
            side: 'both',
            weight_kg: 100,
            reps: 5,
            rir: 2,
            is_warmup: false,
            notes: '',
            created_at: T1,
            updated_at: T1,
          },
          {
            id: 's-2',
            client_id: C2,
            session_id: SESSION_ID,
            user_id: OTHER_ID,
            exercise_id: SQUAT_ID,
            set_index: 0,
            side: 'both',
            weight_kg: 50,
            reps: 5,
            rir: 2,
            is_warmup: false,
            notes: '',
            created_at: T1,
            updated_at: T1,
          },
        ],
        food_logs: [],
        body_weight_logs: [],
      },
      MANUEL_ID,
    );
    const changes = await pullChanges(fake.client, MANUEL_ID);
    expect(changes).toHaveLength(1);
    expect(changes[0].clientId).toBe(C1);
  });

  test('applyPulledChanges no sobrescribe un pendiente local', async () => {
    await saveSetOffline({
      clientId: C5,
      sessionId: SESSION_ID,
      exerciseId: SQUAT_ID,
      setIndex: 0,
      weightKg: 100,
      reps: 5,
      rir: 2,
    });
    const applied = await applyPulledChanges([
      setChange(C5, 105, 5, T3),
    ]);
    expect(applied.skipped).toHaveLength(1);
    expect(applied.applied).toHaveLength(0);
    const local = await db.sets.where('clientId').equals(C5).first();
    expect(local?.weightKg).toBe(100);
    expect(local?.syncState).toBe('pending');
  });

  test('applyPulledChanges actualiza una fila local ya sincronizada', async () => {
    await db.sets.add({
      clientId: C5,
      sessionId: SESSION_ID,
      exerciseId: SQUAT_ID,
      weightKg: 100,
      reps: 5,
      syncState: 'synced',
      createdAt: T1,
      updatedAt: T1,
    });
    const applied = await applyPulledChanges([
      setChange(C5, 105, 5, T3),
    ]);
    expect(applied.applied).toHaveLength(1);
    const local = await db.sets.where('clientId').equals(C5).first();
    expect(local?.weightKg).toBe(105);
    expect(local?.syncState).toBe('synced');
  });
});

describe('SyncBadgeLive (T8)', () => {
  const src = () =>
    fs.readFileSync(
      path.join(ROOT, 'components', 'SyncBadgeLive.tsx'),
      'utf8',
    );

  test('usa navigator.onLine y el contador real de Dexie', () => {
    expect(src()).toContain('navigator.onLine');
    expect(src()).toContain('pendingCount');
    expect(src()).toContain('SyncBadge');
    expect(src()).toContain('hierro83:sync-queue-changed');
  });

  test('el layout usa SyncBadgeLive, no el badge estático', () => {
    const layout = fs.readFileSync(
      path.join(ROOT, 'app', 'layout.tsx'),
      'utf8',
    );
    expect(layout).toContain('SyncBadgeLive');
    expect(layout).not.toContain('<SyncBadge online');
  });

  test('usa solo clases de tokens, sin hex crudo', () => {
    expect(src()).not.toMatch(/#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})\b/);
  });
});

describe('página de sesión guarda offline en fallo de red (T8)', () => {
  const src = () =>
    fs.readFileSync(
      path.join(ROOT, 'app', '(tabs)', 'entreno', '[id]', 'page.tsx'),
      'utf8',
    );

  test('en catch guarda con saveSetOffline y avisa que se sincronizará', () => {
    expect(src()).toContain('saveSetOffline');
    expect(src()).toContain('Guardada sin conexión');
    expect(src()).toContain('se sincronizará');
  });
});

describe('rutas /api/sync sin entorno de Neon', () => {
  test('POST /api/sync/push con body inválido: 400 antes de tocar la base', async () => {
    const { POST } = await import('../app/api/sync/push/route');
    const res = await POST(
      new Request('http://localhost/api/sync/push', {
        method: 'POST',
        body: JSON.stringify({ changes: 'no-es-un-array' }),
      }),
    );
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: 'invalid_input' });
  });

  test('POST /api/sync/push con body válido sin entorno: 500 genérico', async () => {
    const { POST } = await import('../app/api/sync/push/route');
    const res = await POST(
      new Request('http://localhost/api/sync/push', {
        method: 'POST',
        body: JSON.stringify({ changes: [setChange(C1, 100, 5, T2)] }),
      }),
    );
    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({ error: 'server_error' });
  });

  test('GET /api/sync/pull con since inválido: 400; sin entorno: 500', async () => {
    const { GET } = await import('../app/api/sync/pull/route');
    const bad = await GET(
      new Request('http://localhost/api/sync/pull?since=no-fecha'),
    );
    expect(bad.status).toBe(400);
    expect(await bad.json()).toEqual({ error: 'invalid_input' });

    const ok = await GET(
      new Request('http://localhost/api/sync/pull'),
    );
    expect(ok.status).toBe(500);
    expect(await ok.json()).toEqual({ error: 'server_error' });
  });
});
