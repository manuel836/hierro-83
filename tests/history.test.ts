import { describe, expect, test } from 'vitest';
import type { DbClient } from '../lib/db/client';
import { getHistoryDetail, listHistory } from '../lib/history/store';
import { getStats } from '../lib/stats/store';
import { historyQuerySchema, statsQuerySchema } from '../lib/validation/history';

type Row = Record<string, unknown>;

/** Cliente falso: filtra, ordena y pagina en memoria, sin RLS. */
function fakeDb(tables: Record<string, Row[]>) {
  const inSizes: number[] = [];
  const from = (table: string) => {
    const filters: Array<(r: Row) => boolean> = [];
    let order: [string, boolean] | null = null;
    let window: [number, number] = [0, Infinity];
    const q = {
      select: () => q,
      eq: (c: string, v: unknown) => (filters.push((r) => r[c] === v), q),
      is: (c: string, v: unknown) => (filters.push((r) => (r[c] ?? null) === v), q),
      in: (c: string, v: unknown[]) => (inSizes.push(v.length), filters.push((r) => v.includes(r[c])), q),
      gte: (c: string, v: string) => (filters.push((r) => Date.parse(String(r[c])) >= Date.parse(v)), q),
      lt: (c: string, v: string) => (filters.push((r) => Date.parse(String(r[c])) < Date.parse(v)), q),
      order: (c: string, o?: { ascending: boolean }) => ((order = [c, o?.ascending ?? true]), q),
      limit: (n: number) => ((window = [0, n - 1]), q),
      range: (a: number, b: number) => ((window = [a, b]), q),
      then: (resolve: (v: { data: Row[]; error: null }) => unknown) => {
        const out = (tables[table] ?? []).filter((r) => filters.every((f) => f(r)));
        if (order) {
          const [c, asc] = order;
          out.sort((a, b) => String(a[c]).localeCompare(String(b[c])) * (asc ? 1 : -1));
        }
        return Promise.resolve(resolve({ data: out.slice(window[0], window[1] + 1), error: null }));
      },
    };
    return q;
  };
  return { db: { from } as unknown as DbClient, inSizes };
}

const ME = 'yo';
const session = (id: string, started_at: string, extra: Row = {}): Row => ({
  id,
  user_id: ME,
  template_id: null,
  started_at,
  ended_at: new Date(Date.parse(started_at) + 3600_000).toISOString(),
  status: 'completed',
  notes: '',
  deleted_at: null,
  ...extra,
});
let n = 0;
const set = (session_id: string, exercise_id: string, extra: Row = {}): Row => ({
  id: `set-${String(++n).padStart(5, '0')}`,
  user_id: ME,
  session_id,
  exercise_id,
  set_index: 0,
  side: 'both',
  weight_kg: '100.00',
  reps: 5,
  rir: null,
  is_warmup: false,
  set_type: 'normal',
  is_pr: false,
  deleted_at: null,
  created_at: `2026-10-31T00:00:${String(n % 60).padStart(2, '0')}Z`,
  ...extra,
});

function seed() {
  return {
    workout_sessions: [
      // 31 de octubre 23:00 en México.
      session('s-oct', '2026-11-01T05:00:00Z', { template_id: 't1' }),
      session('s-nov', '2026-11-01T06:30:00Z'),
      session('s-open', '2026-10-10T12:00:00Z', { status: 'active' }),
      session('s-del', '2026-10-11T12:00:00Z', { deleted_at: '2026-10-12T00:00:00Z' }),
      session('s-other', '2026-10-12T12:00:00Z', { user_id: 'otro' }),
    ],
    sets: [
      set('s-oct', 'bench', { is_warmup: true, weight_kg: 40 }),
      set('s-oct', 'bench', { set_index: 1, is_pr: true }),
      set('s-oct', 'squat', { set_index: 0 }),
      set('s-oct', 'squat', { set_index: 1, deleted_at: '2026-11-01T00:00:00Z' }),
    ],
    session_exercises: [
      { id: 'a', session_id: 's-oct', exercise_id: 'squat', position: 0 },
      { id: 'b', session_id: 's-oct', exercise_id: 'bench', position: 1 },
    ],
    workout_templates: [{ id: 't1', user_id: ME, name: 'Día A' }],
    exercises: [
      { id: 'squat', slug: 'squat', name: 'Sentadilla', image_start: null, primary_muscles: ['quadriceps'], secondary_muscles: [], muscle_groups: [] },
      { id: 'bench', slug: 'bench-press', name: 'Banca', image_start: null, primary_muscles: ['pectoralis_major'], secondary_muscles: [], muscle_groups: [] },
    ],
    body_weight_logs: [
      { user_id: ME, log_date: '2026-10-01', weight_kg: '91.00' },
      { user_id: ME, log_date: '2026-11-01', weight_kg: '89.50' },
    ],
  };
}

describe('historial', () => {
  test('una sesión del 31 a las 23:00 en México cae en su mes local', async () => {
    const { db } = fakeDb(seed());
    const oct = await listHistory(db, ME, '2026-10', new Date('2026-11-02T12:00:00Z'));
    expect(oct.sessions).toEqual([
      {
        id: 's-oct',
        name: 'Día A',
        date: '2026-10-31',
        startedAt: '2026-11-01T05:00:00Z',
        durationMin: 60,
        totalSets: 2,
        volumeKg: 1000,
        prCount: 1,
        exercises: ['Sentadilla', 'Banca'],
      },
    ]);
    const nov = await listHistory(db, ME, '2026-11');
    expect(nov.sessions.map((s) => [s.id, s.name])).toEqual([['s-nov', 'Entreno libre']]);
  });

  test('una competencia se llama así por cómo empiezan sus notas', async () => {
    const { db } = fakeDb({
      ...seed(),
      workout_sessions: [
        session('meet', '2026-11-07T16:00:00Z', { notes: 'Competencia. Sentadilla: 180 válido. Total: 180 kg.' }),
        session('libre', '2026-11-06T16:00:00Z', { notes: 'Pensando en la Competencia' }),
      ],
    });
    const { sessions } = await listHistory(db, ME, '2026-11');
    expect(sessions.map(({ name }) => name)).toEqual(['Competencia', 'Entreno libre']);
  });

  test('sin mes usa el actual; la racha mira todo el historial', async () => {
    const { db } = fakeDb(seed());
    const result = await listHistory(db, ME, undefined, new Date('2026-11-04T12:00:00Z'));
    expect(result.sessions.map((s) => s.id)).toEqual(['s-nov']);
    expect(result.streakWeeks).toBe(1);
  });

  test('parte los .in() y no recorta más de 1000 filas', async () => {
    const tables = seed();
    tables.workout_sessions = Array.from({ length: 160 }, (_, i) =>
      session(`s${i}`, '2026-10-05T12:00:00Z'),
    );
    tables.sets = tables.workout_sessions.flatMap((s) =>
      Array.from({ length: 8 }, () => set(String(s.id), 'squat')),
    );
    const { db, inSizes } = fakeDb(tables);
    const { sessions } = await listHistory(db, ME, '2026-10');
    expect(sessions.reduce((sum, s) => sum + s.totalSets, 0)).toBe(1280);
    expect(Math.max(...inSizes)).toBe(150);
  });

  test('detalle en orden, con calentamiento y sin series borradas', async () => {
    const { db } = fakeDb(seed());
    const detail = await getHistoryDetail(db, ME, 's-oct');
    expect(detail.templateId).toBe('t1');
    expect(detail.exercises.map((e) => [e.id, e.sets.length])).toEqual([
      ['squat', 1],
      ['bench', 2],
    ]);
    expect(detail.exercises[1].sets[0]).toMatchObject({ isWarmup: true, weightKg: 40 });
  });

  test.each(['s-open', 's-del', 's-other', 'nada'])('404 para %s', async (id) => {
    const { db } = fakeDb(seed());
    await expect(getHistoryDetail(db, ME, id)).rejects.toMatchObject({ status: 404 });
  });
});

describe('estadísticas', () => {
  test('volumen semanal, 1RM estimado, total y peso corporal', async () => {
    const tables = seed();
    const { db } = fakeDb(tables);
    const stats = await getStats(db, ME, 2, new Date('2026-11-04T12:00:00Z'));
    expect(stats.weeklySets).toEqual([
      { weekStart: '2026-10-26', groups: { pecho: 1, 'cuádriceps': 1 } },
      { weekStart: '2026-11-02', groups: {} },
    ]);
    expect(stats.lifts.squat).toEqual([{ date: '2026-10-31', kg: 112.5 }]);
    expect(stats.lifts.deadlift).toEqual([]);
    expect(stats.total).toBeNull();
    expect(stats.bodyweightKg).toBe(89.5);
  });

  test('sin datos', async () => {
    const stats = await getStats(fakeDb({}).db, ME, 1);
    expect(stats).toMatchObject({ total: null, bodyweightKg: null });
  });
});

describe('validación', () => {
  test('mes y semanas', () => {
    expect(historyQuerySchema.safeParse({ month: '2026-13' }).success).toBe(false);
    expect(historyQuerySchema.safeParse({}).success).toBe(true);
    expect(statsQuerySchema.parse({}).weeks).toBe(8);
    expect(statsQuerySchema.safeParse({ weeks: '0' }).success).toBe(false);
  });
});
