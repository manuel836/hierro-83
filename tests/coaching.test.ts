/**
 * Coaching: el almacén del coach y de quien entrena (T10, S18, F07).
 *
 * Reglas duras (la base las repite con RLS, 0018; aquí se comprueban en el store):
 * - Un coach solo ve a alguien con relación activa; si no, 403.
 * - Un dato que falta es null, no cero.
 * - El check-in lo escribe quien entrena, solo el que toca ahora.
 */
import { describe, expect, test } from 'vitest';
import {
  answerCheckIn,
  endAthlete,
  getAthlete,
  getCode,
  getMyCoach,
  joinCoach,
  leaveCoach,
  listAthletes,
  peekCoach,
  setCheckInDay,
  type CoachStoreClient,
} from '../lib/coach/store';
import { checkInBodySchema, checkInDaySchema, codeBodySchema } from '../lib/validation/coach';
import { fakeDb, type Row } from './fake-db';

const COACH = '11111111-1111-4111-8111-111111111111';
const ANA = '22222222-2222-4222-8222-222222222222';
const BETO = '33333333-3333-4333-8333-333333333333';
const STRANGER = '55555555-5555-4555-8555-555555555555';
/** Jueves 31 de diciembre en México. */
const NOW = new Date('2026-12-31T18:00:00Z');
/** Pide el check-in los lunes. */
const MONDAYS = { day: 0, since: '2026-12-14' };
const ANSWERS = { energy: 'good', soreness: 'some', stress: 'low' } as const;

type Rpc = (name: string, args?: Row) => { data?: unknown; error?: { code: string } | null };

/** El falso de siempre, con funciones de la base y, si se pide, inserts que chocan. */
function seeded(extra: Record<string, Row[]> = {}, rpc: Rpc = () => ({})) {
  const fake = fakeDb(
    {
      profiles: [
        { id: ANA, name: '', email: 'ana@ejemplo.local' },
        { id: BETO, name: 'Beto', email: 'beto@ejemplo.local' },
      ],
      coach_clients: [
        { id: 'cc-1', coach_id: COACH, client_id: ANA, status: 'active', checkin_schedule: MONDAYS },
        { id: 'cc-2', coach_id: COACH, client_id: BETO, status: 'active', checkin_schedule: {} },
        { id: 'cc-3', coach_id: COACH, client_id: STRANGER, status: 'former', checkin_schedule: {} },
      ],
      ...extra,
    },
    COACH,
  );
  const calls: [string, Row | undefined][] = [];
  const client = {
    ...fake.client,
    from: fake.client.from,
    rpc: async (name: string, args?: Row) => {
      calls.push([name, args]);
      return { data: null, error: null, ...rpc(name, args) };
    },
  } as unknown as CoachStoreClient;
  return { tables: fake.tables, client, calls };
}

/** Lo que devuelve `my_coach` a Ana. */
const myCoach: Rpc = () => ({
  data: [{ link_id: 'cc-1', coach_id: COACH, name: 'Memo', schedule: MONDAYS }],
});

const session = (id: string, at: string, more: Row = {}): Row => ({
  id,
  user_id: ANA,
  status: 'completed',
  started_at: at,
  ended_at: null,
  template_id: null,
  program_day_id: null,
  notes: '',
  deleted_at: null,
  ...more,
});
const set = (id: string, more: Row = {}): Row => ({
  id,
  user_id: ANA,
  session_id: 's1',
  exercise_id: 'e1',
  set_index: 0,
  weight_kg: 100,
  reps: 5,
  is_warmup: false,
  deleted_at: null,
  ...more,
});
const log = (id: string, day: string, more: Row): Row => ({
  id,
  user_id: ANA,
  log_date: day,
  deleted_at: null,
  ...more,
});

describe('lo que ve el coach', () => {
  test('la lista trae solo relaciones activas, primero quien contestó, y sin nombre usa el correo', async () => {
    const fake = seeded({
      check_ins: [{ id: 'c1', coach_client_id: 'cc-1', due_date: '2026-12-28', status: 'completed' }],
    });
    expect(await listAthletes(fake.client, COACH, NOW)).toEqual([
      { clientId: ANA, name: 'ana', email: 'ana@ejemplo.local', day: 0, state: 'answered' },
      { clientId: BETO, name: 'Beto', email: 'beto@ejemplo.local', day: null, state: null },
    ]);
    fake.tables.check_ins = [];
    expect((await listAthletes(fake.client, COACH, NOW))[0].state).toBe('open');
    expect(await listAthletes(fake.client, STRANGER, NOW)).toEqual([]);
  });

  test('la semana, los entrenos y los check-ins, sin lo borrado', async () => {
    const fake = seeded({
      workout_sessions: [
        session('s1', '2026-12-30T17:00:00Z', { template_id: 't1' }),
        session('s2', '2026-12-10T17:00:00Z'),
        session('s3', '2026-12-29T17:00:00Z', { deleted_at: '2026-12-29T18:00:00Z' }),
        session('s4', '2026-12-31T17:00:00Z', { status: 'active' }),
      ],
      sets: [set('a'), set('b', { is_warmup: true }), set('c', { deleted_at: '2026-12-30T19:00:00Z' })],
      body_weight_logs: [
        log('w1', '2026-12-30', { weight_kg: 89 }),
        log('w2', '2026-12-26', { weight_kg: '90' }),
        log('w3', '2026-12-20', { weight_kg: 91 }),
      ],
      sleep_logs: [log('h1', '2026-12-30', { sleep_hours: 7 }), log('h2', '2026-12-29', { sleep_hours: null })],
      cardio_logs: [log('k1', '2026-12-30', { duration_min: 20 }), log('k2', '2026-12-25', { duration_min: 15 })],
      session_reviews: [{ id: 'r1', session_id: 's1', coach_id: COACH, client_id: ANA, feedback: 'Bien' }],
      check_ins: [
        { id: 'c1', coach_client_id: 'cc-1', due_date: '2026-12-21', status: 'completed', answers: ANSWERS },
      ],
    }, () => ({ data: [{ days: 2, kcal: 2250, protein_g: 140 }] }));
    const athlete = await getAthlete(fake.client, COACH, ANA, NOW);
    expect(athlete.week).toEqual({
      workouts: 1,
      weightKg: 89.5,
      weightChangeKg: -1.5,
      sleepHours: 7,
      cardioMin: 35,
      foodDays: 2,
      kcal: 2250,
      proteinG: 140,
    });
    expect(fake.calls).toEqual([['athlete_food', { p_client: ANA, p_from: '2026-12-25', p_to: '2026-12-31' }]]);
    expect(athlete.sessions).toEqual([
      // La rutina es privada: se dice «Rutina», no «Entreno libre».
      { id: 's1', date: '2026-12-30', name: 'Rutina', sets: 1, volumeKg: 500, reviewed: true, lifts: [{ name: 'Ejercicio propio', sets: [{ kg: 100, reps: 5, rir: null }] }] },
      { id: 's2', date: '2026-12-10', name: 'Entreno libre', sets: 0, volumeKg: 0, reviewed: false, lifts: [] },
    ]);
    expect(athlete.weeks.map(({ due, state }) => [due, state])).toEqual([
      ['2026-12-28', 'open'],
      ['2026-12-21', 'answered'],
      ['2026-12-14', 'missed'],
    ]);
  });

  test('sin datos es null, no cero', async () => {
    const { week } = await getAthlete(seeded().client, COACH, BETO, NOW);
    expect(week).toEqual({
      workouts: 0,
      weightKg: null,
      weightChangeKg: null,
      sleepHours: null,
      cardioMin: null,
      foodDays: 0,
      kcal: null,
      proteinG: null,
    });
  });

  test('sin vínculo activo no se ve ni se termina (403)', async () => {
    const fake = seeded();
    for (const [coach, client] of [[COACH, STRANGER], [STRANGER, ANA]]) {
      await expect(getAthlete(fake.client, coach, client, NOW)).rejects.toMatchObject({ status: 403 });
      await expect(endAthlete(fake.client, coach, client)).rejects.toMatchObject({ status: 403 });
    }
    await endAthlete(fake.client, COACH, ANA);
    expect(fake.tables.coach_clients.map((l) => l.status)).toEqual(['former', 'active', 'former']);
  });

  test('el día se elige con la fecha local, y la base dice quién puede', async () => {
    const fake = seeded();
    await setCheckInDay(fake.client, ANA, 2, new Date('2027-01-01T03:00:00Z'));
    expect(fake.calls).toEqual([['set_checkin_day', { p_client: ANA, p_day: 2, p_since: '2026-12-31' }]]);
    const denied = seeded({}, () => ({ error: { code: 'PT403' } }));
    await expect(setCheckInDay(denied.client, ANA, 2, NOW)).rejects.toMatchObject({ status: 403 });
  });
});

describe('código y conexión', () => {
  test('el código lo genera la base; cambiarlo pide uno nuevo', async () => {
    const fake = seeded({}, () => ({ data: 'ABCD2345' }));
    expect(await getCode(fake.client)).toBe('ABCD2345');
    await getCode(fake.client, true);
    expect(fake.calls).toEqual([['coach_code', { p_new: false }], ['coach_code', { p_new: true }]]);
    await expect(getCode(seeded({}, () => ({ error: { code: 'XX000' } })).client)).rejects.toMatchObject({ status: 500 });
  });

  test('ver de quién es: el ajeno da nombre, el propio y el que no existe no', async () => {
    const fake = seeded({ coach_codes: [{ coach_id: COACH, code: 'ABCD2345' }] }, (_, args) => ({
      data: args?.p_code === 'ZZZZ2222' ? null : 'Memo',
    }));
    await expect(peekCoach(fake.client, ANA, 'ABCD2345')).resolves.toBe('Memo');
    await expect(peekCoach(fake.client, COACH, 'ABCD2345')).rejects.toMatchObject({ code: 'own_code' });
    await expect(peekCoach(fake.client, ANA, 'ZZZZ2222')).rejects.toMatchObject({ status: 404 });
  });

  test('los rechazos de join_coach llegan con su código', async () => {
    for (const [code, status, error] of [
      ['PT404', 404, 'code_not_found'],
      ['PT400', 400, 'own_code'],
      ['PT409', 409, 'has_coach'],
      ['XX000', 500, 'server_error'],
    ] as const) {
      const fake = seeded({}, () => ({ error: { code } }));
      await expect(joinCoach(fake.client, 'ABCD2345')).rejects.toMatchObject({ status, code: error });
    }
  });

  test('terminar solo cierra lo propio y repetirlo no falla', async () => {
    const fake = seeded();
    await leaveCoach(fake.client, ANA);
    await leaveCoach(fake.client, ANA);
    expect(fake.tables.coach_clients.map((l) => l.status)).toEqual(['former', 'active', 'former']);
  });
});

describe('quien entrena', () => {
  test('sin coach no hay nada que mostrar ni que contestar', async () => {
    const fake = seeded({}, () => ({ data: [] }));
    await expect(getMyCoach(fake.client, ANA, NOW)).resolves.toEqual({ coach: null, checkIn: null, reviews: [], messages: [] });
    await expect(answerCheckIn(fake.client, ANA, '2026-12-28', ANSWERS, NOW)).rejects.toMatchObject({
      status: 403,
    });
  });

  test('la energía sale de la revisión más nueva de los últimos 6 días', async () => {
    const review = (at: string, answers: Row): Row => ({ user_id: ANA, created_at: at, answers });
    const fake = seeded(
      {
        program_reviews: [review('2026-12-29T10:00:00Z', { recovery: 'poor' })],
        nutrition_reviews: [review('2026-12-30T10:00:00Z', { energy: 'fair' })],
      },
      myCoach,
    );
    expect((await getMyCoach(fake.client, ANA, NOW)).checkIn).toEqual({
      due: '2026-12-28',
      answers: null,
      energy: 'fair',
    });
    fake.tables.program_reviews = [review('2026-12-20T10:00:00Z', { recovery: 'poor' })];
    fake.tables.nutrition_reviews = [];
    expect((await getMyCoach(fake.client, ANA, NOW)).checkIn?.energy).toBeNull();
  });

  test('contesta y corrige el que toca sin duplicar; otro está cerrado', async () => {
    const fake = seeded({ check_ins: [] }, myCoach);
    await answerCheckIn(fake.client, ANA, '2026-12-28', ANSWERS, NOW);
    await answerCheckIn(fake.client, ANA, '2026-12-28', { ...ANSWERS, stress: 'high' }, NOW);
    expect(fake.tables.check_ins).toHaveLength(1);
    expect(fake.tables.check_ins[0]).toMatchObject({
      coach_client_id: 'cc-1',
      client_id: ANA,
      coach_id: COACH,
      status: 'completed',
      answers: { stress: 'high' },
    });
    expect((await getMyCoach(fake.client, ANA, NOW)).checkIn?.answers?.stress).toBe('high');
    await expect(answerCheckIn(fake.client, ANA, '2026-12-21', ANSWERS, NOW)).rejects.toMatchObject({
      status: 409,
      code: 'check_in_closed',
    });
  });

  test('si otra pantalla la creó a la vez, el choque se resuelve corrigiendo', async () => {
    const results = [[], [{ id: 'c1' }]];
    let updates = 0;
    const query = {
      update: () => query,
      eq: () => query,
      select: async () => ({ data: results[updates++], error: null }),
      insert: async () => ({ error: { code: '23505' } }),
    };
    const client = {
      from: () => query,
      rpc: async () => ({ data: myCoach('my_coach').data, error: null }),
    } as unknown as CoachStoreClient;
    await answerCheckIn(client, ANA, '2026-12-28', ANSWERS, NOW);
    expect(updates).toBe(2);
  });
});

describe('validación zod en el borde', () => {
  test('el código se limpia y debe medir 8', () => {
    expect(codeBodySchema.parse({ code: ' abcd-2345 ' })).toEqual({ code: 'ABCD2345' });
    expect(codeBodySchema.safeParse({ code: 'ABC-234' }).success).toBe(false);
    expect(codeBodySchema.safeParse({ code: 'ABCD2345', coach_id: COACH }).success).toBe(false);
  });

  test('el check-in pide las tres respuestas; la nota vacía se omite', () => {
    const body = { due: '2026-12-28', answers: { ...ANSWERS, note: '   ' } };
    expect(checkInBodySchema.parse(body).answers).toEqual(ANSWERS);
    for (const answers of [{ energy: 'good' }, { ...ANSWERS, energy: 4 }, { ...ANSWERS, note: 'x'.repeat(501) }]) {
      expect(checkInBodySchema.safeParse({ ...body, answers }).success).toBe(false);
    }
  });

  test('el día va de 0 a 6, o null para quitarlo', () => {
    expect([0, 6, null].every((day) => checkInDaySchema.safeParse({ day }).success)).toBe(true);
    expect([7, -1, 1.5, '1'].some((day) => checkInDaySchema.safeParse({ day }).success)).toBe(false);
  });
});
