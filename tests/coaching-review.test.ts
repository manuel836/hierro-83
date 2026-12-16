/**
 * Tests de coaching — revisión, check-ins, mensajería (T11, F07).
 *
 * TDD: estos tests se escribieron antes que la implementación.
 *
 * Reglas duras (schema.sql, replica/):
 * - Solo el coach activo revisa una sesión; el feedback y la
 *   nota para la siguiente sesión se guardan en
 *   `session_reviews`, y la nota aparece en la siguiente
 *   sesión del cliente (S10) vía `getSession().coachNote`.
 * - Un check-in vencido se marca `missed`, nunca cero: un día
 *   sin check-in no es un cero en ninguna media.
 * - Mensajería solo entre las dos partes de una relación
 *   `coach_clients` activa; un tercero recibe 403.
 * - El coach_id / sender_id lo pone el servidor desde la
 *   sesión, nunca viene del body.
 */
import { describe, expect, test } from 'vitest';
import {
  answerCheckIn,
  checkInStatusFor,
  createCheckIn,
  getCheckIn,
  listCheckInsForClient,
  todayLocal,
  type CheckInStoreClient,
} from '../lib/coach/checkins';
import { listMessages, sendMessage } from '../lib/coach/messages';
import {
  getNextSessionNote,
  reviewSession,
} from '../lib/coach/review';
import { getSession } from '../lib/sessions/store';
import {
  checkInAnswerSchema,
  checkInCreateSchema,
  messageBodySchema,
  reviewBodySchema,
} from '../lib/validation/coach';

const COACH_ID = '11111111-1111-4111-8111-111111111111';
const CLIENT_ID = '22222222-2222-4222-8222-222222222222';
const STRANGER_ID = '33333333-3333-4333-8333-333333333333';
const SESSION_ID = '44444444-4444-4444-8444-444444444444';
const TODAY = '2026-12-14';

type Row = Record<string, unknown>;

/**
 * Cliente Supabase falso en memoria (patrón T3/T8/T9/T10):
 * select/insert/update/upsert con eq/in/order/limit/single
 * y thenable.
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
    let op: 'select' | 'insert' | 'update' | 'upsert' = 'select';
    let insertRows: Row[] = [];
    let updatePatch: Row = {};
    let upsertConflict: string[] = [];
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
          return { id: nextId(), created_at: stamp, updated_at: stamp, ...r };
        });
        rows.push(...inserted);
        return { data: inserted, error: null };
      }
      if (op === 'upsert') {
        const out: Row[] = [];
        for (const r of insertRows) {
          const existing = rows.find((row) =>
            upsertConflict.every((col) => row[col] === r[col]),
          );
          if (existing) {
            Object.assign(existing, r);
            out.push(existing);
          } else {
            const stamp = new Date(base + counter * 1000).toISOString();
            counter += 1;
            const created = {
              id: nextId(),
              created_at: stamp,
              updated_at: stamp,
              ...r,
            };
            rows.push(created);
            out.push(created);
          }
        }
        return { data: out, error: null };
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
      return { data: out, error: null };
    }

    const api: Record<string, unknown> = {
      select: () => api,
      insert: (rows: Row | Row[]) => {
        op = 'insert';
        insertRows = Array.isArray(rows) ? rows : [rows];
        return api;
      },
      upsert: (rows: Row | Row[], opts?: { onConflict?: string }) => {
        op = 'upsert';
        insertRows = Array.isArray(rows) ? rows : [rows];
        upsertConflict = (opts?.onConflict ?? '')
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean);
        return api;
      },
      update: (patch: Row) => {
        op = 'update';
        updatePatch = patch;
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
    client: client as unknown as CheckInStoreClient,
    tables,
  };
}

/** Base con Manuel como coach activo de un cliente, y un extraño. */
function seededFake() {
  return fakeSupabase(
    {
      profiles: [
        {
          id: COACH_ID,
          name: 'Manuel',
          email: 'manuel@ejemplo.local',
          units: 'kg',
          language: 'es',
        },
        {
          id: CLIENT_ID,
          name: 'Atleta',
          email: 'atleta@ejemplo.local',
          units: 'kg',
          language: 'es',
        },
      ],
      coach_clients: [
        {
          id: 'cc-1',
          coach_id: COACH_ID,
          client_id: CLIENT_ID,
          status: 'active',
        },
      ],
      workout_sessions: [
        {
          id: SESSION_ID,
          user_id: CLIENT_ID,
          template_id: null,
          status: 'completed',
          started_at: '2026-12-14T17:00:00.000Z',
        },
      ],
      sets: [],
      session_reviews: [],
      check_ins: [],
      coach_messages: [],
    },
    COACH_ID,
  );
}

describe('revisión de sesión (plan T11, paso 1)', () => {
  test('feedback del coach aparece en la siguiente sesión del cliente', async () => {
    const fake = seededFake();
    const review = await reviewSession(fake.client, COACH_ID, {
      sessionId: SESSION_ID,
      feedback: 'Baja 2.5 kg en la 4ª serie',
      nextSessionNote: 'Sentadilla 4x5 a 97.5',
    });
    expect(review.sessionId).toBe(SESSION_ID);
    expect(review.feedback).toBe('Baja 2.5 kg en la 4ª serie');
    expect(review.nextSessionNote).toBe('Sentadilla 4x5 a 97.5');
    // La nota es lo que ve el cliente al empezar su siguiente sesión.
    const note = await getNextSessionNote(fake.client, CLIENT_ID);
    expect(note).toContain('97.5');
    expect(fake.tables.session_reviews).toHaveLength(1);
  });

  test('la nota del coach se ve en getSession (S10)', async () => {
    const fake = seededFake();
    await reviewSession(fake.client, COACH_ID, {
      sessionId: SESSION_ID,
      feedback: 'Baja 2.5 kg en la 4ª serie',
      nextSessionNote: 'Sentadilla 4x5 a 97.5',
    });
    const session = await getSession(fake.client, CLIENT_ID, SESSION_ID);
    expect(session.coachNote).toContain('97.5');
  });

  test('un tercero no puede revisar la sesión (403, nada creado)', async () => {
    const fake = seededFake();
    await expect(
      reviewSession(fake.client, STRANGER_ID, {
        sessionId: SESSION_ID,
        feedback: 'Baja 2.5 kg en la 4ª serie',
        nextSessionNote: 'Sentadilla 4x5 a 97.5',
      }),
    ).rejects.toMatchObject({ status: 403 });
    expect(fake.tables.session_reviews).toHaveLength(0);
  });

  test('revisión de sesión inexistente → 404', async () => {
    const fake = seededFake();
    await expect(
      reviewSession(fake.client, COACH_ID, {
        sessionId: '55555555-5555-4555-8555-555555555555',
        feedback: 'Bien',
        nextSessionNote: '',
      }),
    ).rejects.toMatchObject({ status: 404 });
  });

  test('sin revisiones, la nota de la siguiente sesión es null', async () => {
    const fake = seededFake();
    expect(await getNextSessionNote(fake.client, CLIENT_ID)).toBeNull();
  });
});

describe('check-ins estructurados', () => {
  test('check-in perdido se marca missed, no cero', async () => {
    const fake = seededFake();
    const created = await createCheckIn(fake.client, COACH_ID, CLIENT_ID, {
      dueDate: '2026-12-10',
    });
    expect(created.status).toBe('pending');
    const got = await getCheckIn(fake.client, CLIENT_ID, created.id, TODAY);
    expect(got.status).toBe('missed');
    expect(got.answers).toEqual({});
    // No se inventa ningún valor: ni peso, ni sueño, ni energía.
    expect(got.answers.weightKg).toBeUndefined();
  });

  test('check-in futuro sigue pending y se lista como tal', async () => {
    const fake = seededFake();
    await createCheckIn(fake.client, COACH_ID, CLIENT_ID, {
      dueDate: '2026-12-15',
    });
    const list = await listCheckInsForClient(
      fake.client,
      COACH_ID,
      CLIENT_ID,
      TODAY,
    );
    expect(list).toHaveLength(1);
    expect(list[0].status).toBe('pending');
  });

  test('el cliente responde su check-in y queda completed', async () => {
    const fake = seededFake();
    // Fecha de vencimiento = hoy real: el test usaba '2026-12-14' fijo
    // y answerCheckIn usa todayLocal() por defecto, así que a partir
    // del 15 dic el check-in ya estaba vencido (409 check_in_closed).
    // La intención es "vence hoy, se puede responder": sin fecha fija.
    const created = await createCheckIn(fake.client, COACH_ID, CLIENT_ID, {
      dueDate: todayLocal(),
    });
    const answered = await answerCheckIn(fake.client, CLIENT_ID, created.id, {
      weightKg: 89.8,
      sleepHours: 7.5,
      energy: 4,
      soreness: 2,
      stress: 2,
    });
    expect(answered.status).toBe('completed');
    expect(answered.answers.weightKg).toBe(89.8);
    expect(answered.answers.sleepHours).toBe(7.5);
    expect(answered.answers.energy).toBe(4);
  });

  test('responder un check-in perdido → 409, no se completa', async () => {
    const fake = seededFake();
    const created = await createCheckIn(fake.client, COACH_ID, CLIENT_ID, {
      dueDate: '2026-12-10',
    });
    await expect(
      answerCheckIn(fake.client, CLIENT_ID, created.id, { energy: 3 }),
    ).rejects.toMatchObject({ status: 409 });
    const got = await getCheckIn(fake.client, CLIENT_ID, created.id, TODAY);
    expect(got.status).toBe('missed');
  });

  test('un extraño no puede crear check-in (403, nada creado)', async () => {
    const fake = seededFake();
    await expect(
      createCheckIn(fake.client, STRANGER_ID, CLIENT_ID, {
        dueDate: '2026-12-15',
      }),
    ).rejects.toMatchObject({ status: 403 });
    expect(fake.tables.check_ins).toHaveLength(0);
  });

  test('checkInStatusFor puro: vencido es missed, completado no cambia', () => {
    expect(
      checkInStatusFor(
        { dueDate: '2026-12-10', status: 'pending' },
        TODAY,
      ),
    ).toBe('missed');
    expect(
      checkInStatusFor(
        { dueDate: '2026-12-10', status: 'completed' },
        TODAY,
      ),
    ).toBe('completed');
    expect(
      checkInStatusFor(
        { dueDate: '2026-12-15', status: 'pending' },
        TODAY,
      ),
    ).toBe('pending');
    expect(
      checkInStatusFor({ dueDate: '2026-12-14', status: 'pending' }, TODAY),
    ).toBe('pending');
  });
});

describe('mensajería coach-cliente', () => {
  test('coach y cliente pueden mensajear y leer en orden', async () => {
    const fake = seededFake();
    await sendMessage(fake.client, COACH_ID, CLIENT_ID, 'Buen trabajo hoy.');
    await sendMessage(fake.client, CLIENT_ID, COACH_ID, 'Gracias, mañana toca banca.');
    const list = await listMessages(fake.client, COACH_ID, CLIENT_ID);
    expect(list).toHaveLength(2);
    expect(list[0].body).toBe('Buen trabajo hoy.');
    expect(list[1].body).toBe('Gracias, mañana toca banca.');
    expect(list[0].senderId).toBe(COACH_ID);
    expect(list[1].senderId).toBe(CLIENT_ID);
  });

  test('un tercero no puede mensajear en una relación ajena (403)', async () => {
    const fake = seededFake();
    await expect(
      sendMessage(fake.client, STRANGER_ID, CLIENT_ID, 'hola'),
    ).rejects.toMatchObject({ status: 403 });
    expect(fake.tables.coach_messages).toHaveLength(0);
    await expect(
      listMessages(fake.client, STRANGER_ID, CLIENT_ID),
    ).rejects.toMatchObject({ status: 403 });
  });
});

describe('validación zod en el borde', () => {
  test('reviewBodySchema exige feedback y sesión válida', () => {
    expect(
      reviewBodySchema.safeParse({
        sessionId: SESSION_ID,
        feedback: 'Baja 2.5 kg',
        nextSessionNote: 'Sentadilla 4x5 a 97.5',
      }).success,
    ).toBe(true);
    expect(
      reviewBodySchema.safeParse({
        sessionId: SESSION_ID,
        feedback: '',
        nextSessionNote: '',
      }).success,
    ).toBe(false);
    expect(
      reviewBodySchema.safeParse({
        sessionId: 'no-uuid',
        feedback: 'Bien',
        nextSessionNote: '',
      }).success,
    ).toBe(false);
  });

  test('messageBodySchema rechaza vacío y más de 5000 caracteres', () => {
    expect(messageBodySchema.safeParse({ body: 'hola' }).success).toBe(true);
    expect(messageBodySchema.safeParse({ body: '' }).success).toBe(false);
    expect(
      messageBodySchema.safeParse({ body: 'x'.repeat(5001) }).success,
    ).toBe(false);
  });

  test('checkInCreateSchema rechaza fecha inválida y clientId no-uuid', () => {
    expect(
      checkInCreateSchema.safeParse({
        clientId: CLIENT_ID,
        dueDate: '2026-12-15',
      }).success,
    ).toBe(true);
    expect(
      checkInCreateSchema.safeParse({
        clientId: CLIENT_ID,
        dueDate: '2026-13-40',
      }).success,
    ).toBe(false);
    expect(
      checkInCreateSchema.safeParse({
        clientId: 'no-uuid',
        dueDate: '2026-12-15',
      }).success,
    ).toBe(false);
  });

  test('checkInAnswerSchema rechaza escalas fuera de 1–5', () => {
    expect(
      checkInAnswerSchema.safeParse({
        answers: { weightKg: 89.8, sleepHours: 7.5, energy: 4 },
      }).success,
    ).toBe(true);
    expect(
      checkInAnswerSchema.safeParse({ answers: { energy: 6 } }).success,
    ).toBe(false);
    expect(
      checkInAnswerSchema.safeParse({ answers: { weightKg: 10 } }).success,
    ).toBe(false);
    expect(checkInAnswerSchema.safeParse({ answers: {} }).success).toBe(
      false,
    );
  });
});
