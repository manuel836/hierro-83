/** Lo que el teléfono guarda para empezar sin señal. */
import { describe, expect, test } from 'vitest';
import type { DbClient } from '../lib/db/client';
import { startProgramDay } from '../lib/programs/store';
import { getReady } from '../lib/sessions/ready';
import { getSession, startSession } from '../lib/sessions/store';
import { fakeDb, type Row } from './fake-db';

const USER = '11111111-1111-4111-8111-111111111111';
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const SQUAT = id(1);
const PRESS = id(2);
const TEMPLATE = id(200);
const PROGRAM = id(400);
const DAY = id(401);

const planned = (exercise_id: string, position: number) => ({
  template_id: TEMPLATE,
  exercise_id,
  position,
  target_sets: 3,
  target_rep_min: 5,
  target_rep_max: 8,
  target_rir: 2,
  target_rest_s: 120,
  superset: null,
  notes: '',
});

function setup(seed: Record<string, Row[]> = {}) {
  const db = fakeDb(
    {
      exercises: [
        { id: SQUAT, user_id: null, slug: 'squat', name: 'Sentadilla', equipment: ['barbell'], image_start: 'a.jpg' },
        { id: PRESS, user_id: null, slug: 'bench-press', name: 'Press de banca', unilateral: false },
      ],
      workout_templates: [{ id: TEMPLATE, user_id: USER, folder: '', name: 'Empuje' }],
      // Desordenada y con un repetido.
      template_exercises: [planned(PRESS, 1), planned(SQUAT, 0), planned(PRESS, 2)],
      programs: [
        { id: PROGRAM, user_id: USER, slug: 'x', name: 'Fuerza', weeks: 1, status: 'active' },
      ],
      program_days: [
        {
          id: DAY,
          program_id: PROGRAM,
          week: 1,
          day: 1,
          title: 'Día A',
          prescription: [
            {
              slug: 'squat',
              name: 'Sentadilla',
              restS: 180,
              notes: 'Profunda',
              sets: [{ reps: 5, weightKg: 100, rir: 2 }],
            },
          ],
        },
      ],
      workout_sessions: [
        { id: id(500), user_id: USER, status: 'completed', started_at: '2026-12-10T17:00:00.000Z' },
      ],
      sets: [
        { id: 's', session_id: id(500), user_id: USER, exercise_id: SQUAT, set_index: 0, weight_kg: 95, reps: 5, is_warmup: false, side: 'both' },
      ],
      session_reviews: [{ client_id: USER, next_session_note: 'Baja más', created_at: '1' }],
      ...seed,
    },
    USER,
  );
  return { client: db.client as unknown as DbClient, tables: db.tables };
}

describe('lo que se puede empezar', () => {
  test('el borrador de una rutina es igual a la sesión que crea el servidor', async () => {
    const { client } = setup();
    const ready = await getReady(client, USER);
    const draft = ready.drafts.find((d) => d.templateId === TEMPLATE)!;
    const row = await startSession(client, USER, { templateId: TEMPLATE, clientId: id(600) });
    expect(row.id).toBe(id(600));
    const session = await getSession(client, USER, row.id!);
    expect(draft.title).toBe('Empuje');
    expect(draft.exercises).toStrictEqual(session.exercises);
    expect(ready.previous).toEqual(session.previous);
    expect(ready.coachNote).toBe(session.coachNote);
  });

  test('el borrador del día es igual a la sesión que crea el servidor', async () => {
    const { client } = setup();
    const ready = await getReady(client, USER);
    const draft = ready.drafts[0];
    const { sessionId } = await startProgramDay(client, USER, PROGRAM, DAY, id(601));
    expect(sessionId).toBe(id(601));
    const session = await getSession(client, USER, sessionId);
    expect(draft).toMatchObject({ programDayId: DAY, templateId: null, title: 'Día A' });
    expect(draft.exercises).toStrictEqual(session.exercises);
    expect(ready.previous[SQUAT]).toEqual(session.previous[SQUAT]);
  });

  test('sin programa quedan las rutinas', async () => {
    const { client } = setup({ programs: [] });
    const { drafts } = await getReady(client, USER);
    expect(drafts.map((d) => d.title)).toEqual(['Empuje']);
  });

  test('un día ya empezado no se ofrece', async () => {
    const { client } = setup();
    await startProgramDay(client, USER, PROGRAM, DAY, id(601));
    const { drafts } = await getReady(client, USER);
    expect(drafts.map((d) => d.programDayId)).toEqual([null]);
  });

  test('un día con un ejercicio que no está en la biblioteca no se ofrece', async () => {
    const { client } = setup({ exercises: [{ id: PRESS, user_id: null, slug: 'bench-press', name: 'Press' }] });
    const { drafts } = await getReady(client, USER);
    expect(drafts.map((d) => d.programDayId)).toEqual([null]);
  });

  test('si falla el programa, quedan las rutinas', async () => {
    const { client } = setup();
    const broken = {
      from: (table: string) => {
        if (table === 'programs') throw new Error('sin programas');
        return client.from(table);
      },
    } as unknown as DbClient;
    const { drafts } = await getReady(broken, USER);
    expect(drafts.map((d) => d.title)).toEqual(['Empuje']);
  });
});
