import { describe, expect, test } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import {
  filterLibrary,
  muscleGroupsOf,
  type ExerciseRow,
} from '../lib/exercises/search';
import {
  buildHistory,
  getExercise,
  getExerciseHistory,
  listExercises,
  type ExerciseStoreClient,
  type HistorySessionInput,
  type HistorySetInput,
} from '../lib/exercises/store';
import { exerciseIdSchema } from '../lib/validation/exercise';

function row(name: string, extra: Partial<ExerciseRow> = {}): ExerciseRow {
  return {
    id: name,
    user_id: null,
    name,
    muscle_groups: ['pecho'],
    equipment: ['barra'],
    unilateral: false,
    ...extra,
  };
}

describe('filterLibrary', () => {
  const rows = [
    row('Bicicleta', { category: 'cardio', muscle_groups: ['cuádriceps'] }),
    row('Estiramiento de pecho', { category: 'stretching' }),
    row('Press de banca', { category: 'strength' }),
    row('Sentadilla búlgara', {
      muscle_groups: ['piernas'],
      primary_muscles: ['quadriceps'],
    }),
  ];
  const names = (found: ExerciseRow[]) => found.map((e) => e.name);

  test('sin texto: fuerza primero, estiramientos y cardio al final', () => {
    expect(names(filterLibrary(rows))).toEqual([
      'Press de banca',
      'Sentadilla búlgara',
      'Bicicleta',
      'Estiramiento de pecho',
    ]);
  });

  test('con texto: sin tildes y primero los que empiezan así', () => {
    expect(names(filterLibrary(rows, { q: 'BULGARA' }))).toEqual(['Sentadilla búlgara']);
    expect(names(filterLibrary(rows, { q: 'es' }))).toEqual([
      'Estiramiento de pecho',
      'Press de banca',
    ]);
  });

  test('grupo por músculos principales, o muscle_groups si no hay', () => {
    expect(muscleGroupsOf(rows[3])).toEqual(['cuádriceps']);
    expect(names(filterLibrary(rows, { muscle: 'cuádriceps' }))).toEqual([
      'Sentadilla búlgara',
      'Bicicleta',
    ]);
    expect(filterLibrary(rows, { muscle: 'piernas' })).toEqual([]);
    expect(filterLibrary(rows, { equipment: 'polea' })).toEqual([]);
  });
});

/** Cliente falso con filtros eq/in/or y range; `max` simula el recorte del servidor. */
function fakeClient(tables: Record<string, Record<string, unknown>[]>) {
  const log: { table: string; select: string; ins: number[]; ranges: number[] }[] = [];
  const client = {
    from(table: string) {
      const entry = { table, select: '', ins: [] as number[], ranges: [] as number[] };
      log.push(entry);
      let rows = tables[table] ?? [];
      const query = {
        select(columns: string) {
          entry.select = columns;
          return query;
        },
        eq(column: string, value: unknown) {
          rows = rows.filter((r) => (r[column] ?? false) === value);
          return query;
        },
        or(filter: string) {
          const own = filter.split('user_id.eq.')[1];
          rows = rows.filter((r) => r.user_id === null || r.user_id === own);
          return query;
        },
        in(column: string, values: unknown[]) {
          entry.ins.push(values.length);
          rows = rows.filter((r) => values.includes(r[column]));
          return query;
        },
        order: () => query,
        limit(n: number) {
          rows = rows.slice(0, n);
          return query;
        },
        range(from: number, to: number) {
          entry.ranges.push(from);
          return Promise.resolve({ data: rows.slice(from, to + 1), error: null });
        },
        then(resolve: (v: { data: unknown; error: null }) => void) {
          resolve({ data: rows, error: null });
        },
      };
      return query;
    },
  };
  return { client: client as unknown as ExerciseStoreClient, log };
}

const set = (session_id: string, extra: Partial<HistorySetInput> = {}): HistorySetInput => ({
  session_id,
  set_index: 0,
  weight_kg: 100,
  reps: 5,
  ...extra,
});
const session = (
  id: string,
  started_at: string,
  status = 'completed',
): HistorySessionInput => ({ id, started_at, status });

describe('buildHistory', () => {
  test('sin series: vacío y best null', () => {
    expect(buildHistory([], [])).toEqual({ sessions: [], e1rm: [], best: null });
  });

  test('ignora calentamiento, borradas y sesiones sin terminar', () => {
    const history = buildHistory(
      [
        set('a', { weight_kg: '100.00', reps: 1 }),
        set('a', { weight_kg: 300, is_warmup: true }),
        set('a', { weight_kg: 300, deleted_at: '2026-01-01T00:00:00Z' }),
        set('b', { weight_kg: 300 }),
        set('c', { is_warmup: true }),
      ],
      [
        session('a', '2026-03-02T03:00:00Z'),
        session('b', '2026-03-03T18:00:00Z', 'active'),
        session('c', '2026-03-04T18:00:00Z'),
      ],
    );
    expect(history.sessions.map((s) => s.sessionId)).toEqual(['a']);
    // Fecha local de México, no la UTC.
    expect(history.sessions[0].date).toBe('2026-03-01');
    expect(history.sessions[0].sets).toEqual([
      { weightKg: 100, reps: 1, rir: null, isPr: false, setType: 'normal' },
    ]);
    expect(history.best).toEqual({ e1rmKg: 100, weightKg: 100, volumeKg: 100 });
  });

  test('1RM solo de 1 a 10 reps: mejor por sesión, ascendente', () => {
    const history = buildHistory(
      [
        set('a', { weight_kg: 100, reps: 5 }),
        set('a', { weight_kg: 90, reps: 3, set_index: 1 }),
        set('b', { weight_kg: 60, reps: 15 }),
        set('c', { weight_kg: 110, reps: 1 }),
      ],
      [
        session('c', '2026-03-09T18:00:00Z'),
        session('b', '2026-03-05T18:00:00Z'),
        session('a', '2026-03-01T18:00:00Z'),
      ],
    );
    expect(history.e1rm).toEqual([
      { date: '2026-03-01', kg: 112.5 },
      { date: '2026-03-09', kg: 110 },
    ]);
    expect(history.best).toEqual({ e1rmKg: 112.5, weightKg: 110, volumeKg: 900 });
    expect(history.sessions.map((s) => s.sessionId)).toEqual(['c', 'b', 'a']);
  });

  test('solo series de más de 10 reps: hay historial pero e1rmKg null', () => {
    const history = buildHistory([set('a', { reps: 12 })], [session('a', '2026-03-01T18:00:00Z')]);
    expect(history.best?.e1rmKg).toBeNull();
    expect(history.e1rm).toEqual([]);
  });

  test('lista 20 sesiones, pero los récords usan todas', () => {
    const ids = Array.from({ length: 25 }, (_, i) => `s${i}`);
    const history = buildHistory(
      ids.map((id, i) => set(id, { weight_kg: i === 0 ? 200 : 100 })),
      ids.map((id, i) => session(id, new Date(Date.UTC(2026, 0, i + 1, 18)).toISOString())),
    );
    expect(history.sessions).toHaveLength(20);
    expect(history.sessions[0].sessionId).toBe('s24');
    expect(history.e1rm).toHaveLength(25);
    expect(history.best?.weightKg).toBe(200);
  });
});

describe('store', () => {
  test('listExercises pagina de 500 y no pide instructions', async () => {
    const fake = fakeClient({
      exercises: Array.from({ length: 701 }, (_, i) => ({
        ...row(`e${i}`),
        image_start: null,
      })),
    });
    const rows = await listExercises(fake.client, 'yo');
    expect(rows).toHaveLength(701);
    expect(rows[0]).not.toHaveProperty('image_start');
    expect(rows[0].imageUrl).toBeNull();
    expect(fake.log.flatMap((e) => e.ranges)).toEqual([0, 500]);
    expect(fake.log[0].select).not.toContain('instructions');
  });

  test('getExercise: null para el ejercicio de otro usuario', async () => {
    const fake = fakeClient({ exercises: [{ ...row('x'), user_id: 'otro' }] });
    expect(await getExercise(fake.client, 'yo', 'x')).toBeNull();
  });

  test('historial: solo lo propio y sesiones en lotes de 150', async () => {
    const ids = Array.from({ length: 160 }, (_, i) => `s${i}`);
    const own = (id: string) => ({ ...set(id), user_id: 'yo', exercise_id: 'x' });
    const fake = fakeClient({
      sets: [...ids.map(own), { ...own('ajena'), user_id: 'otro' }],
      workout_sessions: [...ids, 'ajena'].map((id) => ({
        ...session(id, '2026-03-01T18:00:00Z'),
        user_id: id === 'ajena' ? 'otro' : 'yo',
      })),
    });
    const history = await getExerciseHistory(fake.client, 'yo', 'x');
    expect(history.e1rm).toHaveLength(160);
    // Los entrenos y lo que pedía cada uno.
    expect(fake.log.flatMap((e) => e.ins)).toEqual([150, 10, 150, 10]);
  });

  test('el id de la ruta debe ser uuid', () => {
    expect(exerciseIdSchema.safeParse('1 or 1=1').success).toBe(false);
    expect(exerciseIdSchema.safeParse('00000000-0000-4000-8000-0000000000a2').success).toBe(true);
  });
});

describe('ExerciseList (sustituye a ExercisePicker)', () => {
  const src = fs.readFileSync(
    path.resolve(__dirname, '..', 'components', 'ExerciseList.tsx'),
    'utf8',
  );

  test('buscador, filtros, limpiar y crear propio', () => {
    for (const text of [
      'Buscar ejercicio',
      'Crear ejercicio propio',
      'Sin ejercicios con ese filtro',
      'Limpiar filtros',
      'Ver más',
      'Ya está',
    ]) {
      expect(src).toContain(text);
    }
  });

  test('usa solo clases de tokens, sin hex crudo', () => {
    expect(src).not.toMatch(/#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})\b/);
    expect(src).toContain('bg-surface');
    expect(src).toContain('text-muted');
  });
});
