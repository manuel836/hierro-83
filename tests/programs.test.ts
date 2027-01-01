/**
 * Programas de fuerza: catálogo (pesos calculados a mano), progresión y
 * store con un cliente falso.
 */
import { describe, expect, test } from 'vitest';
import {
  findProgram,
  mergeExercises,
  PROGRAMS,
  roundLoad,
  toTrainingMax,
  type ProgramDayPlan,
} from '../lib/programs/catalog';
import { formatSets } from '../lib/programs/format';
import { finalMaxes, nextMaxes, testSets } from '../lib/programs/progression';
import {
  createNextCycle,
  createProgram,
  finishProgram,
  getMaxes,
  getProgram,
  listPrograms,
  proposeNextCycle,
  startProgramDay,
  toSessionExercises,
} from '../lib/programs/store';
import { openReview, swapInProgram } from '../lib/planner/store';
import { getReady } from '../lib/sessions/ready';
import { fakeDb as memoryDb } from './fake-db';
import type { DbClient } from '../lib/db/client';
import {
  nextCycleSchema,
  programCreateSchema,
} from '../lib/validation/program';

const ONE_RM = { squat: 160, 'bench-press': 120, deadlift: 170, ohp: 70 };

/** Slugs de la biblioteca (campo id de RepDB), comprobados contra el dataset. */
const SLUGS = [
  'back-extension', 'barbell-curl', 'barbell-row', 'bench-press', 'deadlift',
  'deficit-deadlift', 'face-pull', 'hanging-leg-raise', 'lat-pulldown',
  'leg-curl', 'leg-press', 'ohp', 'paused-bench-press', 'pull-up',
  'romanian-deadlift', 'squat', 'tricep-pushdown',
];

function build(slug: string, roundTo = 2.5): ProgramDayPlan[] {
  const definition = findProgram(slug)!;
  return definition.build({
    trainingMax: toTrainingMax(definition, ONE_RM),
    roundTo,
    cycle: 1,
  });
}

const find = (days: ProgramDayPlan[], week: number, day: number) =>
  days.find((d) => d.week === week && d.day === day)!;
const sets = (days: ProgramDayPlan[], week: number, day: number, slug: string) =>
  find(days, week, day).exercises.find((e) => e.slug === slug)!.sets;
const weights = (...args: Parameters<typeof sets>) =>
  sets(...args).map((s) => s.weightKg);

describe('catálogo', () => {
  test('número de días, semanas y ejercicios sin repetir por día', () => {
    const counts = Object.fromEntries(PROGRAMS.map((p) => [p.slug, build(p.slug).length]));
    expect(counts).toEqual({
      '531': 48,
      'lineal-5x5': 24,
      gzclp: 32,
      'powerlifting-12': 48,
      dup: 18,
    });
    for (const program of PROGRAMS) {
      const days = build(program.slug);
      expect(Math.max(...days.map((d) => d.week))).toBe(program.weeks);
      expect(days.filter((d) => d.week === 1)).toHaveLength(program.daysPerWeek);
      for (const d of days) {
        const slugs = d.exercises.map((e) => e.slug);
        expect(new Set(slugs).size).toBe(slugs.length);
      }
    }
  });

  test('los slugs usados están fijados', () => {
    const used = PROGRAMS.flatMap((p) =>
      build(p.slug).flatMap((d) => d.exercises.map((e) => e.slug)),
    );
    expect([...new Set(used)].sort()).toEqual(SLUGS);
  });

  test('5/3/1: 90 % del 1RM, complemento unido y descarga', () => {
    const days = build('531');
    // Sentadilla: máximo de entrenamiento 144.
    const week1 = sets(days, 1, 1, 'squat');
    expect(week1.map((s) => s.weightKg)).toEqual([92.5, 107.5, 122.5, 72.5, 72.5, 72.5, 72.5, 72.5]);
    expect(week1.map((s) => s.pct)).toEqual([65, 75, 85, 50, 50, 50, 50, 50]);
    expect(week1.map((s) => Boolean(s.amrap))).toEqual([false, false, true, false, false, false, false, false]);
    // Banca 108, peso muerto 153, militar 63.
    expect(weights(days, 2, 2, 'bench-press').slice(0, 3)).toEqual([75, 87.5, 97.5]);
    expect(weights(days, 3, 3, 'deadlift').slice(0, 3)).toEqual([115, 130, 145]);
    expect(sets(days, 3, 3, 'deadlift').slice(0, 3).map((s) => s.reps)).toEqual([5, 3, 1]);
    expect(weights(days, 4, 4, 'ohp')).toEqual([25, 32.5, 37.5]);
    // Ciclo 2: +5 en sentadilla (149), +2.5 en banca (110.5). Ciclo 3: 154.
    expect(weights(days, 5, 1, 'squat').slice(0, 3)).toEqual([97.5, 112.5, 127.5]);
    expect(weights(days, 5, 2, 'bench-press').slice(0, 3)).toEqual([72.5, 82.5, 95]);
    expect(weights(days, 9, 1, 'squat').slice(0, 3)).toEqual([100, 115, 130]);
    expect(find(days, 1, 2).title).toBe('Banca');
    expect(find(days, 1, 1).exercises).toHaveLength(3);
  });

  test('lineal 5×5: sube por sesión y no pasa del 87.5 %', () => {
    const days = build('lineal-5x5');
    expect(weights(days, 1, 1, 'squat')).toEqual(Array(5).fill(112.5));
    expect(weights(days, 1, 2, 'squat')[0]).toBe(115);
    expect(weights(days, 1, 1, 'bench-press')[0]).toBe(85);
    expect(weights(days, 1, 3, 'bench-press')[0]).toBe(87.5);
    expect(sets(days, 1, 2, 'deadlift')).toHaveLength(1);
    expect(weights(days, 1, 2, 'deadlift')).toEqual([120]);
    expect(weights(days, 2, 1, 'deadlift')).toEqual([125]);
    expect(weights(days, 1, 2, 'ohp')[0]).toBe(50);
    expect(weights(days, 1, 1, 'barbell-row')[0]).toBeNull();
    // Topes: 140, 105, 148.75 → 147.5, 61.25 → 60.
    const top = (slug: string) =>
      Math.max(...days.flatMap((d) => d.exercises.filter((e) => e.slug === slug).flatMap((e) => e.sets.map((s) => s.weightKg!))));
    expect([top('squat'), top('bench-press'), top('deadlift'), top('ohp')]).toEqual([140, 105, 147.5, 60]);
  });

  test('GZCLP: T1 con tope 95 %, T2 y T3 sin peso fijo', () => {
    const days = build('gzclp');
    expect(weights(days, 1, 1, 'squat')).toEqual(Array(5).fill(127.5));
    expect(sets(days, 1, 1, 'squat')[4].amrap).toBe(true);
    expect(weights(days, 2, 1, 'squat')[0]).toBe(132.5);
    expect(weights(days, 8, 1, 'squat')[0]).toBe(150);
    expect(weights(days, 1, 1, 'bench-press')).toEqual([72.5, 72.5, 72.5]);
    expect(weights(days, 8, 1, 'bench-press')[0]).toBe(80);
    expect(weights(days, 1, 2, 'ohp')[0]).toBe(55);
    expect(weights(days, 1, 4, 'deadlift')[0]).toBe(135);
    expect(sets(days, 1, 1, 'lat-pulldown')[2]).toMatchObject({ reps: 15, weightKg: null, rir: 1, amrap: true });
  });

  test('powerlifting 12: bloques, descargas y prueba', () => {
    const days = build('powerlifting-12');
    const squat = (week: number) => sets(days, week, 1, 'squat');
    expect([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11].map((w) => squat(w)[0].pct)).toEqual([65, 67.5, 70, 60, 75, 77.5, 80, 65, 85, 87.5, 90]);
    expect([1, 4, 5, 8, 9].map((w) => `${squat(w).length}x${squat(w)[0].reps}`)).toEqual(['4x8', '3x5', '5x4', '3x4', '4x2']);
    expect(squat(1)[0].weightKg).toBe(105);
    expect(squat(11)[0].weightKg).toBe(145);
    expect(weights(days, 12, 1, 'squat')).toEqual([145, 152.5, 160]);
    expect(weights(days, 12, 2, 'bench-press')).toEqual([107.5, 115, 120]);
    expect(weights(days, 12, 3, 'deadlift')).toEqual([152.5, 162.5, 170]);
    expect(weights(days, 12, 4, 'bench-press')).toEqual([72.5, 72.5, 72.5]);
    expect(weights(days, 1, 4, 'bench-press')[0]).toBe(72.5);
  });

  test('DUP: rota volumen, fuerza y potencia', () => {
    const days = build('dup');
    expect(weights(days, 1, 1, 'squat')).toEqual(Array(4).fill(112.5));
    expect(weights(days, 1, 1, 'bench-press')).toEqual(Array(5).fill(95));
    expect(weights(days, 1, 1, 'deadlift')).toEqual(Array(6).fill(122.5));
    expect(sets(days, 1, 2, 'squat')[0]).toMatchObject({ reps: 4, pct: 80 });
    expect(sets(days, 3, 1, 'squat')[0].pct).toBe(72.5);
    expect(sets(days, 5, 1, 'squat')[0].pct).toBe(75);
  });

  test('redondeo y barra', () => {
    expect(roundLoad(93.6)).toBe(92.5);
    expect(roundLoad(93.75)).toBe(95);
    expect(roundLoad(93.6, 1.25)).toBe(93.75);
    expect(roundLoad(93.6, 5)).toBe(95);
    expect(roundLoad(9)).toBe(20);
    expect(roundLoad(0)).toBe(20);
  });

  test('unión de ejercicios repetidos y texto de las series', () => {
    const merged = mergeExercises([
      { slug: 'squat', name: 'S', restS: 90, sets: [{ reps: 5, weightKg: 100, pct: 80, amrap: true }] },
      { slug: 'leg-curl', name: 'L', restS: 60, sets: [{ reps: 8, repsMax: 12, weightKg: null, rir: 2 }] },
      { slug: 'squat', name: 'S', restS: 180, sets: [{ reps: 10, weightKg: 72.5, pct: 50 }, { reps: 10, weightKg: 72.5, pct: 50 }] },
    ]);
    expect(merged.map((e) => e.slug)).toEqual(['squat', 'leg-curl']);
    expect(merged[0].restS).toBe(180);
    expect(formatSets(merged[0].sets)).toEqual(['5+ × 100 kg (80%)', '2 series: 10 × 72.5 kg (50%)']);
    expect(formatSets(merged[1].sets)).toEqual(['8–12 reps · RIR 2']);
  });

  test('las filas de la sesión respetan los topes de la base', () => {
    const rows = toSessionExercises(
      's1',
      [
        { slug: 'squat', name: 'S', restS: 1200, sets: Array(25).fill({ reps: 150, weightKg: 50 }), notes: 'x'.repeat(600) },
        { slug: 'ohp', name: 'O', restS: 60, sets: [{ reps: 0, weightKg: null, rir: 1 }] },
      ],
      new Map([['squat', 'a'], ['ohp', 'b']]),
    );
    expect(rows[0]).toMatchObject({ target_sets: 20, target_rep_min: 100, target_rep_max: 100, target_rest_s: 900, target_rir: null, position: 0 });
    expect(rows[0].notes).toHaveLength(500);
    expect(rows[1]).toMatchObject({ target_rep_min: 1, target_rep_max: 1, target_rir: 1, position: 1 });
    expect(Object.keys(rows[0])).toEqual(Object.keys(rows[1]));
  });
});

describe('máximos del siguiente ciclo', () => {
  test('sube, mantiene, dos fallos y sin datos', () => {
    const result = nextMaxes(ONE_RM, {
      squat: [false, true],
      'bench-press': [true, false],
      deadlift: [false, false],
      ohp: [true, null],
    });
    expect(result.map((r) => [r.lift, r.proposed])).toEqual([
      ['squat', 165],
      ['bench-press', 120],
      ['deadlift', 170],
      ['ohp', 70],
    ]);
    expect(result[2].reason).toContain('Dos ciclos');
    expect(result[3].reason).toContain('Sin datos');
    expect(nextMaxes({ squat: 100 }, {})).toHaveLength(1);
  });

  test('serie de prueba: la «+» más pesada de cada ciclo', () => {
    const days = build('531').map((d, i) => ({ ...d, id: `d${i}`, prescription: d.exercises }));
    const squat = testSets(days, 4).filter((t) => t.lift === 'squat');
    expect(squat.map((t) => [t.cycle, t.weightKg, t.reps])).toEqual([
      [1, 137.5, 1],
      [2, 142.5, 1],
      [3, 147.5, 1],
    ]);
    const definition = findProgram('531')!;
    expect(finalMaxes(definition, { trainingMax: { squat: 144 }, roundTo: 2.5, cycle: 1 })).toEqual({ squat: 154 });
  });
});

type Row = Record<string, unknown>;
const USER = 'u1';

function fakeDb(seed: Record<string, Row[]> = {}, fail: string[] = []) {
  const tables: Record<string, Row[]> = {
    exercises: SLUGS.map((slug) => ({ id: `ex-${slug}`, slug, user_id: null })),
    programs: [],
    program_days: [],
    workout_sessions: [],
    session_exercises: [],
    sets: [],
    ...seed,
  };
  let counter = 0;
  const query = (table: string) => {
    let op = 'select';
    let payload: Row[] = [];
    let max = Infinity;
    const filters: Array<(r: Row) => boolean> = [];
    const run = async () => {
      if (fail.includes(`${op}:${table}`)) return { data: null, error: { message: 'boom' } };
      const rows = tables[table];
      const match = rows.filter((r) => filters.every((f) => f(r)));
      if (op === 'insert') {
        const added = payload.map((r) => ({ id: `${table}-${++counter}`, ...r }));
        rows.push(...added);
        return { data: added, error: null };
      }
      if (op === 'update') match.forEach((r) => Object.assign(r, payload[0]));
      if (op === 'delete') tables[table] = rows.filter((r) => !match.includes(r));
      return { data: match.slice(0, max).map((r) => ({ ...r })), error: null };
    };
    const api = {
      select: () => api,
      order: () => api,
      limit: (n: number) => ((max = n), api),
      insert: (r: Row | Row[]) => ((op = 'insert'), (payload = [r].flat()), api),
      update: (r: Row) => ((op = 'update'), (payload = [r]), api),
      delete: () => ((op = 'delete'), api),
      eq: (c: string, v: unknown) => (filters.push((r) => r[c] === v), api),
      gte: (c: string, v: string) => (filters.push((r) => String(r[c]) >= v), api),
      in: (c: string, v: unknown[]) => (filters.push((r) => v.includes(r[c])), api),
      single: async () => {
        const res = await run();
        return { data: res.data?.[0] ?? null, error: res.error };
      },
      then: (ok: (v: unknown) => void, ko?: (e: unknown) => void) => run().then(ok, ko),
    };
    return api;
  };
  return { client: { from: query } as unknown as DbClient, tables };
}

const INPUT = { slug: '531', maxes: ONE_RM, roundTo: 2.5, startedOn: '2026-12-23' };

describe('store', () => {
  test('máximos: mejor 1RM reciente, sin calentamiento ni sesiones abiertas', async () => {
    const set = (session_id: string, weight_kg: number, reps: number, extra: Row = {}) => ({
      session_id, weight_kg, reps, user_id: USER, exercise_id: 'ex-squat',
      is_warmup: false, deleted_at: null, created_at: '2026-12-01T00:00:00.000Z', ...extra,
    });
    const { client } = fakeDb({
      workout_sessions: [
        { id: 's1', user_id: USER, status: 'completed', started_at: '2026-12-01T00:00:00.000Z' },
        { id: 's2', user_id: USER, status: 'active', started_at: '2026-12-20T00:00:00.000Z' },
        { id: 's0', user_id: USER, status: 'completed', started_at: '2026-01-01T00:00:00.000Z' },
      ],
      sets: [
        set('s1', 140, 5),
        set('s1', 150, 12),
        set('s1', 200, 1, { is_warmup: true }),
        set('s2', 190, 1),
        set('s0', 195, 1),
      ],
    });
    const maxes = await getMaxes(client, USER, new Date('2026-12-23T00:00:00Z'));
    expect(maxes).toEqual({ squat: 157.5, 'bench-press': null, deadlift: null, ohp: null });
  });

  test('crear: programa, días y 409 con uno activo', async () => {
    const { client, tables } = fakeDb();
    const program = await createProgram(client, USER, INPUT);
    expect(tables.program_days).toHaveLength(48);
    expect(tables.programs[0]).toMatchObject({ user_id: USER, coach_id: null, status: 'active' });
    expect(program.config).toEqual({
      trainingMax: { squat: 144, 'bench-press': 108, deadlift: 153, ohp: 63 },
      roundTo: 2.5,
      cycle: 1,
    });
    await expect(createProgram(client, USER, INPUT)).rejects.toMatchObject({ status: 409, code: 'active_program_exists' });
    await expect(createProgram(client, 'u2', { ...INPUT, maxes: { squat: 100 } })).rejects.toMatchObject({ code: 'missing_max' });
    const list = await listPrograms(client, USER);
    expect(list.active).toMatchObject({ totalDays: 48, doneDays: 0 });
    expect(list.catalog).toHaveLength(5);
  });

  test('si fallan los días no queda programa', async () => {
    const { client, tables } = fakeDb({}, ['insert:program_days']);
    await expect(createProgram(client, USER, INPUT)).rejects.toMatchObject({ status: 500 });
    expect(tables.programs).toHaveLength(0);
  });

  test('empezar un día crea la sesión y bloquea otra', async () => {
    const { client, tables } = fakeDb();
    const program = await createProgram(client, USER, INPUT);
    const { days } = await getProgram(client, USER, program.id);
    const { sessionId } = await startProgramDay(client, USER, program.id, days[0].id, 'c1');
    expect(tables.workout_sessions[0]).toMatchObject({ program_day_id: days[0].id, template_id: null, status: 'active' });
    expect(tables.session_exercises.map((r) => r.exercise_id)).toEqual(['ex-squat', 'ex-leg-curl', 'ex-hanging-leg-raise']);
    expect(tables.session_exercises[0]).toMatchObject({ target_sets: 8, target_rep_min: 5, target_rep_max: 10 });
    expect((tables.session_exercises[0].planned_sets as unknown[])).toHaveLength(8);
    expect((await getProgram(client, USER, program.id)).days[0].status).toBe('in_progress');
    await expect(startProgramDay(client, USER, program.id, days[1].id, 'c2')).rejects.toMatchObject({
      code: 'active_session_exists',
      details: { sessionId },
    });
    await expect(startProgramDay(client, 'u2', program.id, days[1].id, 'c3')).rejects.toMatchObject({ status: 404 });
  });

  test('si falla la segunda parte se borra la sesión', async () => {
    const { client, tables } = fakeDb({}, ['insert:session_exercises']);
    const program = await createProgram(client, USER, INPUT);
    const day = tables.program_days[0].id as string;
    await expect(startProgramDay(client, USER, program.id, day, 'c1')).rejects.toMatchObject({ status: 500 });
    expect(tables.workout_sessions).toHaveLength(0);
  });

  test('el de un coach no tapa al propio y un día hecho no se repite', async () => {
    const { client, tables } = fakeDb({
      programs: [
        { id: 'coach-1', user_id: USER, slug: null, name: 'Del coach', weeks: 4, status: 'active', config: {}, created_at: '2026-12-22' },
        { id: 'own-1', user_id: USER, slug: '531', name: '5/3/1', weeks: 12, status: 'active', config: {}, created_at: '2026-12-01' },
      ],
      program_days: [{ id: 'd1', program_id: 'own-1', week: 1, day: 1, title: 'A', prescription: [] }],
    });
    const list = await listPrograms(client, USER);
    expect(list.active?.id).toBe('own-1');
    expect(list.past.map((p) => p.id)).toEqual(['coach-1']);
    tables.workout_sessions.push({ id: 's1', user_id: USER, program_day_id: 'd1', status: 'completed' });
    await expect(startProgramDay(client, USER, 'own-1', 'd1', 'c1')).rejects.toMatchObject({ code: 'day_done' });
  });

  test('programa de coach: se lista y no se repite', async () => {
    const { client } = fakeDb({
      programs: [{ id: 'coach-1', user_id: USER, slug: null, name: 'Del coach', weeks: 4, status: 'active', config: {} }],
      program_days: [{ id: 'd1', program_id: 'coach-1', week: 1, day: 1, title: 'A', prescription: [] }],
    });
    expect((await listPrograms(client, USER)).active).toMatchObject({ slug: null, config: null, totalDays: 1 });
    await expect(startProgramDay(client, USER, 'coach-1', 'd1', 'c1')).rejects.toMatchObject({ code: 'empty_day' });
    await expect(proposeNextCycle(client, USER, 'coach-1')).rejects.toMatchObject({ code: 'not_repeatable' });
  });

  test('siguiente ciclo: la propuesta no escribe y confirmar crea', async () => {
    const { client, tables } = fakeDb();
    const program = await createProgram(client, USER, INPUT);
    await expect(proposeNextCycle(client, USER, program.id)).rejects.toMatchObject({ code: 'program_not_finished' });
    // Semana 11: sentadilla con su serie «+» lograda; banca, fallada.
    const week11 = (day: number) => tables.program_days.find((d) => d.week === 11 && d.day === day)!.id;
    tables.workout_sessions.push(
      { id: 's1', user_id: USER, status: 'completed', program_day_id: week11(1) },
      { id: 's2', user_id: USER, status: 'completed', program_day_id: week11(2) },
    );
    const set = (session_id: string, exercise_id: string, weight_kg: number) => ({
      session_id, exercise_id, weight_kg, reps: 1, user_id: USER, is_warmup: false, deleted_at: null,
    });
    tables.sets.push(set('s1', 'ex-squat', 147.5), set('s2', 'ex-bench-press', 100));
    await finishProgram(client, USER, program.id, 'completed');
    const before = JSON.stringify(tables);
    const proposal = await proposeNextCycle(client, USER, program.id);
    expect(JSON.stringify(tables)).toBe(before);
    expect(proposal.cycle).toBe(2);
    expect(proposal.proposals.map((p) => [p.lift, p.current, p.proposed])).toEqual([
      ['squat', 154, 159],
      ['bench-press', 113, 113],
      ['deadlift', 163, 163],
      ['ohp', 68, 68],
    ]);
    const next = await createNextCycle(client, USER, program.id, { squat: 159, 'bench-press': 113, deadlift: 163, ohp: 68 }, '2027-03-20');
    expect(next.config).toMatchObject({ cycle: 2, trainingMax: { squat: 159 } });
    expect(tables.program_days).toHaveLength(96);
    expect(tables.workout_sessions).toHaveLength(2);
  });
});

describe('validación', () => {
  test('máximos, fecha y propuesta o confirmación', () => {
    expect(programCreateSchema.safeParse(INPUT).success).toBe(true);
    expect(programCreateSchema.safeParse({ ...INPUT, maxes: { squat: 5 } }).success).toBe(false);
    expect(programCreateSchema.safeParse({ ...INPUT, startedOn: '2026-02-30' }).success).toBe(false);
    expect(nextCycleSchema.safeParse({}).success).toBe(true);
    expect(nextCycleSchema.safeParse({ maxes: {} }).success).toBe(false);
  });
});

describe('programa de un coach, con un ejercicio propio', () => {
  const seed = () =>
    memoryDb(
      {
        exercises: [
          { id: 'mio', user_id: USER, slug: null, name: 'Zancada', equipment: [] },
          { id: 'otro', user_id: USER, slug: null, name: 'Puente', equipment: [] },
          { id: 'sq', user_id: null, slug: 'squat', name: 'Sentadilla', equipment: [] },
        ],
        programs: [{ id: 'p1', user_id: USER, slug: 'coach', name: 'De Memo', weeks: 1, status: 'active', config: { trainingMax: {}, roundTo: 2.5, cycle: 1 } }],
        program_days: [
          { id: 'd1', program_id: 'p1', week: 1, day: 1, title: 'Pierna', prescription: [{ slug: 'propio:mio', name: 'Zancada', restS: 60, sets: [{ reps: 8, weightKg: 20 }] }] },
        ],
      },
      USER,
    );

  test('sale listo sin señal y se empieza', async () => {
    const fake = seed();
    const db = fake.client as unknown as DbClient;
    const { drafts } = await getReady(db, USER);
    expect(drafts.map((d) => [d.title, d.exercises.map((e) => e.exercise_id)])).toEqual([['Pierna', ['mio']]]);
    await startProgramDay(db, USER, 'p1', 'd1', 'sesion');
    expect(fake.tables.session_exercises.map((e) => e.exercise_id)).toEqual(['mio']);
  });

  test('cambiar un ejercicio propio lo nombra por su id y no toca el gimnasio', async () => {
    const calls: Record<string, unknown>[] = [];
    const db = {
      ...seed().client,
      rpc: async (_: string, args: Record<string, unknown>) => (calls.push(args), { error: null }),
    } as unknown as DbClient;
    await swapInProgram(db, USER, { programDayId: 'd1', fromExerciseId: 'mio', toExerciseId: 'otro', reason: 'unavailable' });
    await swapInProgram(db, USER, { programDayId: 'd1', fromExerciseId: 'mio', toExerciseId: 'sq', reason: 'dislike' });
    expect(calls.map((c) => [c.p_slug, c.p_list])).toEqual([['propio:mio', 'excluded'], ['propio:mio', 'excluded']]);
    const [days] = calls.map((c) => c.p_days as { prescription: { slug: string }[] }[]);
    expect(days[0].prescription[0].slug).toBe('propio:otro');
  });

  test('no abre la revisión de la semana ni el siguiente ciclo', async () => {
    const db = seed().client as unknown as DbClient;
    const { active } = await listPrograms(db, USER);
    expect(active?.slug).toBe('coach');
    await expect(openReview(db, USER, active)).resolves.toBeNull();
    await expect(proposeNextCycle(db, USER, 'p1')).rejects.toMatchObject({ code: 'not_repeatable' });
  });
});
