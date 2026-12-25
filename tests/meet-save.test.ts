/** De la competencia al historial, y lo que se guarda en el teléfono. */
import { beforeEach, describe, expect, test, vi } from 'vitest';
import type { DbClient } from '../lib/db/client';
import { freshDay } from '../lib/meet/day';
import { firstMeet, hasUnsavedResult, keepMeet, readMeet } from '../lib/meet/phone';
import { meetExercises, meetNotes, toSession } from '../lib/meet/save';
import type { Attempt, Meet } from '../lib/meet/types';
import type { ActiveProgram } from '../lib/programs/store';
import { syncSession } from '../lib/sessions/sync';
import { toUpload, Workbook } from '../lib/sessions/workbook';
import { sessionUploadSchema } from '../lib/validation/session-sync';
import { fakeDb } from './fake-db';

const USER = '11111111-1111-4111-8111-111111111111';
const MEET = '99999999-9999-4999-8999-999999999999';
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const LIBRARY = [
  { id: id(9), user_id: USER, name: 'Sentadilla' },
  { id: id(1), user_id: null, name: 'Sentadilla trasera con barra' },
  { id: id(8), user_id: null, name: 'Sentadilla frontal con barra' },
  { id: id(2), user_id: null, name: 'Press de banca con barra' },
  { id: id(3), user_id: null, name: 'Peso muerto con barra' },
  { id: id(4), user_id: null, name: 'Peso muerto sumo con barra' },
];
const tried = (at: string, ...kilos: number[]): Attempt[] =>
  kilos.map((kg, i) => ({ kg: Math.abs(kg), good: kg > 0, feel: null, at: `2027-03-06T${at}:${10 + i}:00.000Z` }));
const meet: Meet = {
  id: MEET, date: '2027-03-06', style: 'normal', started: true, saved: false,
  clock: { startsAt: '10:00', lifters: 12, groups: 1, group: 1, before: 5, late: 0 },
  lifts: {
    squat: { ...freshDay(180, 'normal'), attempts: tried('16', 162.5, 172.5, -182.5) },
    bench: { ...freshDay(120, 'normal'), attempts: tried('17', -107.5, -107.5, -107.5) },
    deadlift: { ...freshDay(200, 'normal'), attempts: tried('18', 180), over: true },
  },
};
const exercises = meetExercises(LIBRARY, 'sumo');

test('reconoce los ejercicios de la biblioteca, con su estilo de peso muerto', () => {
  expect(exercises).toEqual({
    squat: { id: id(1), name: 'Sentadilla trasera con barra' },
    bench: { id: id(2), name: 'Press de banca con barra' },
    deadlift: { id: id(4), name: 'Peso muerto sumo con barra' },
  });
  expect(meetExercises(LIBRARY, null).deadlift?.id).toBe(id(3));
});

test('las notas dicen todo, también los nulos', () => {
  expect(meetNotes(meet)).toBe(
    'Competencia. Sentadilla: 162.5 válido, 172.5 válido, 182.5 nulo. Banca: 107.5 nulo, 107.5 nulo, 107.5 nulo. Peso muerto: 180 válido. Sin total.',
  );
  const { squat, deadlift } = meet.lifts;
  expect(meetNotes({ ...meet, lifts: { squat, deadlift } })).toMatch(/Total: 352\.5 kg\.$/);
});

describe('como entreno', () => {
  test('cada válido es una serie de una; el que no tuvo ninguno no entra', () => {
    const session = toSession(meet, exercises)!;
    expect(session.sets.map((s) => [s.exercise_id, s.weight_kg, s.reps, s.set_index])).toEqual([
      [id(1), 162.5, 1, 0], [id(1), 172.5, 1, 1], [id(4), 180, 1, 0],
    ]);
    expect(session).toMatchObject({
      id: MEET, status: 'completed', started_at: '2027-03-06T16:10:00.000Z', ended_at: '2027-03-06T18:10:00.000Z',
    });
    expect(session.exercises.map((e) => e.exercise_id)).toEqual([id(1), id(4)]);
    // Guardarlo otra vez da las mismas series, no otras.
    expect(toSession(meet, exercises)).toEqual(session);
    expect(new Set(session.sets.map((s) => s.client_id)).size).toBe(3);
  });

  test('sin ninguno válido, o sin saber qué ejercicio es, no hay nada que guardar', () => {
    const { bench } = meet.lifts;
    expect(toSession({ ...meet, lifts: { bench } }, exercises)).toBeNull();
    expect(toSession(meet, { squat: exercises.squat })).toBeNull();
  });

  test('sube como cualquier entreno, con sus notas, y dos veces es una', async () => {
    const db = fakeDb({ exercises: LIBRARY.map(({ id: key, name }) => ({ id: key, name })) }, USER);
    const client = db.client as unknown as DbClient;
    const box = new Map<string, string>();
    const storage = { getItem: (key: string) => box.get(key) ?? null, setItem: (key: string, value: string) => void box.set(key, value) };
    const book = new Workbook(storage, vi.fn());
    book.begin(toSession(meet, exercises)!);
    expect(book.open()).toBeNull();
    const upload = sessionUploadSchema.parse(JSON.parse(JSON.stringify(toUpload(book.get(MEET)!))));
    for (let i = 0; i < 2; i += 1) await syncSession(client, USER, MEET, upload);
    expect(db.tables.sets.filter((row) => !row.deleted_at)).toHaveLength(3);
    expect(db.tables.workout_sessions).toMatchObject([{ id: MEET, status: 'completed', notes: meetNotes(meet) }]);
  });
});

test('la libreta dice si lo tiene guardado, y lo suelta si no subió ni cupo', () => {
  const box = new Map<string, string>();
  let full = false;
  const storage = {
    getItem: (key: string) => box.get(key) ?? null,
    setItem: (key: string, value: string) => {
      if (full) throw new DOMException('lleno', 'QuotaExceededError');
      box.set(key, value);
    },
  };
  const book = new Workbook(storage, vi.fn());
  expect(book.keeps(MEET)).toBe(false);
  book.begin(toSession(meet, exercises)!);
  expect(book.keeps(MEET)).toBe(true);
  book.drop(MEET);
  expect([book.keeps(MEET), book.waiting()]).toEqual([false, 0]);
  full = true;
  book.begin(toSession(meet, exercises)!);
  expect([book.keeps(MEET), book.waiting() > 0]).toEqual([false, true]);
  book.drop(MEET);
  expect(book.waiting()).toBe(0);
});

describe('en el teléfono', () => {
  let box: Map<string, string>;
  let full: boolean;
  beforeEach(() => {
    box = new Map();
    full = false;
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => box.get(key) ?? null,
      setItem: (key: string, value: string) => {
        if (full) throw new DOMException('lleno', 'QuotaExceededError');
        box.set(key, value);
      },
    });
    return () => vi.unstubAllGlobals();
  });

  test('se lee igual que se guardó; lo roto no abre, y sin espacio lo dice', () => {
    expect(readMeet()).toBeNull();
    expect(keepMeet(meet)).toBe(true);
    expect(readMeet()).toEqual(meet);
    box.set('h83-competencia', '{"id":"x"}');
    expect(readMeet()).toBeNull();
    box.set('h83-competencia', 'roto');
    expect(readMeet()).toBeNull();
    full = true;
    expect(keepMeet(meet)).toBe(false);
  });

  test('un resultado con marcas que no pasó al historial se avisa antes de salir de la cuenta', () => {
    const { bench } = meet.lifts;
    const kept = (value: Meet | null) => {
      keepMeet(value);
      return hasUnsavedResult();
    };
    expect([null, meet, { ...meet, saved: true }, { ...meet, started: false }, { ...meet, lifts: { bench } }].map(kept)).toEqual([
      false, true, false, false, false,
    ]);
  });

  test('empieza con la fecha y los máximos de su programa', () => {
    const program = (slug: string | null, meetDate: string) =>
      ({
        slug,
        config: { trainingMax: { squat: 162, 'bench-press': 108, ohp: 60 }, roundTo: 2.5, cycle: 1, planner: { powerlifting: { meetDate } } },
      }) as unknown as ActiveProgram;
    const own = firstMeet('x', program(null, '2027-03-06'), '2027-03-01');
    expect([own.date, own.lifts.squat?.bestKg, own.lifts.deadlift]).toEqual(['2027-03-06', 162.5, undefined]);
    // El 5/3/1 guarda 90 % del máximo.
    expect(firstMeet('x', program('531', '2027-02-01'), '2027-03-01')).toMatchObject({ date: null, lifts: { squat: { bestKg: 180 } } });
    expect(firstMeet('x', null, '2027-03-01').lifts).toEqual({});
  });
});
