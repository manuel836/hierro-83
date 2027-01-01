/** La rutina que arma un coach: llenar las semanas, avisar de un peso de más y dejarla como un programa. */
import { describe, expect, test } from 'vitest';
import { missing, prepare, type Copy, type Current } from '../lib/backup/plan';
import { TABLES, type Row } from '../lib/backup/tables';
import { fillWeeks, planDays, resizeWeeks, setsOf, startKg, tooHeavy, type Cell, type RoutineDay } from '../lib/coach/routine';
import { routineSendSchema } from '../lib/validation/coach';

const cell = (more: Partial<Cell> = {}): Cell => ({
  sets: 3,
  reps: 5,
  repsMax: null,
  kg: 100,
  rir: 2,
  deload: false,
  ...more,
});

describe('llenar las semanas', () => {
  test('sube lo mismo cada semana y la última, si se pide, descarga desde la anterior', () => {
    expect(fillWeeks(cell(), 3, { step: 2.5, deload: false }).map((c) => c.kg)).toEqual([100, 102.5, 105]);
    const weeks = fillWeeks(cell(), 4, { step: 2.5, deload: true });
    expect(weeks.map((c) => c.deload)).toEqual([false, false, false, true]);
    expect(weeks[3]).toEqual(cell({ sets: 2, kg: 95, rir: 4, deload: true }));
  });

  test('sin peso no se inventa, no baja de cero y una sola semana no descarga', () => {
    expect(fillWeeks(cell({ kg: null }), 2, { step: 2.5, deload: false }).map((c) => c.kg)).toEqual([null, null]);
    expect(fillWeeks(cell({ kg: 2 }), 3, { step: -5, deload: false }).map((c) => c.kg)).toEqual([2, 0, 0]);
    expect(fillWeeks(cell(), 1, { step: 2.5, deload: true })).toEqual([cell()]);
  });

  test('alargar repite la última que no es descarga; acortar quita las del final', () => {
    const weeks = fillWeeks(cell(), 3, { step: 2.5, deload: true });
    expect(resizeWeeks(weeks, 5).map((c) => [c.kg, c.deload])).toEqual([
      [100, false],
      [102.5, false],
      [92.5, true],
      [102.5, false],
      [102.5, false],
    ]);
    expect(resizeWeeks(weeks, 1)).toEqual([cell()]);
  });
});

test('las series: el rango solo si es mayor y la descarga marcada', () => {
  expect(setsOf(cell({ sets: 2, repsMax: 8 }))).toEqual(Array(2).fill({ reps: 5, repsMax: 8, weightKg: 100, rir: 2 }));
  expect(setsOf(cell({ sets: 1, repsMax: 5, deload: true }))).toEqual([
    { reps: 5, repsMax: null, weightKg: 100, rir: 2, deload: true },
  ]);
});

test('avisa de un peso que no cabe en su máximo, y calla si no se sabe', () => {
  expect(tooHeavy(cell({ kg: 100, reps: 5, rir: 2 }), 130)).toBeNull();
  expect(tooHeavy(cell({ kg: 140, reps: 5, rir: 2 }), 130)).toBeGreaterThan(130);
  expect(tooHeavy(cell({ kg: null }), 130)).toBeNull();
  expect(tooHeavy(cell({ kg: 200 }), null)).toBeNull();
  // Con muchas repeticiones no hay estimación, pero un disparate sí se ve.
  expect(tooHeavy(cell({ kg: 120, reps: 12, rir: 2 }), 100)).toBe(160);
  expect(tooHeavy(cell({ kg: 60, reps: 12, rir: 2 }), 100)).toBeNull();
});

test('el peso de arranque sale de su máximo y nunca dispara el aviso', () => {
  expect(startKg(cell(), 120)).toBe(100);
  expect(startKg(cell(), null)).toBeNull();
  for (const maxKg of [5, 20, 63.5, 120, 210]) {
    for (const reps of [1, 5, 8, 12, 20]) {
      for (const rir of [null, 0, 3]) {
        const first = cell({ reps, rir });
        const kg = startKg(first, maxKg)!;
        if (kg > 2.5) expect(tooHeavy({ ...first, kg }, maxKg)).toBeNull();
      }
    }
  }
});

const day = (weekday: number, exerciseId: string, notes = ''): RoutineDay => ({
  weekday,
  title: `Día ${weekday}`,
  exercises: [{ exerciseId, name: 'Sentadilla', restS: 120, notes, cells: [cell(), cell({ kg: 105 })] }],
});

test('los días quedan de lunes a domingo, una vez por semana', () => {
  const planned = planDays([day(4, 'b'), day(0, 'a', 'Lenta')], 2, (id) => `slug-${id}`);
  expect(planned.map((d) => [d.week, d.day, d.title, d.prescription[0].slug])).toEqual([
    [1, 1, 'Día 0', 'slug-a'],
    [1, 2, 'Día 4', 'slug-b'],
    [2, 1, 'Día 0', 'slug-a'],
    [2, 2, 'Día 4', 'slug-b'],
  ]);
  expect(planned[0].prescription[0].notes).toBe('Lenta');
  expect(planned[1].prescription[0]).not.toHaveProperty('notes');
  expect(planned[2].prescription[0].sets[0].weightKg).toBe(105);
});

test('lo que se manda se comprueba en el borde', () => {
  const id = '11111111-1111-4111-8111-111111111111';
  const good = { id, name: ' Fuerza ', note: '', weeks: 2, days: [day(0, id)], update: null };
  expect(routineSendSchema.parse(good).name).toBe('Fuerza');
  const one = day(0, id);
  const withCell = (more: Partial<Cell>) => ({
    ...good,
    days: [{ ...one, exercises: [{ ...one.exercises[0], cells: [cell(more), cell()] }] }],
  });
  expect(routineSendSchema.safeParse(withCell({ kg: 62.25, repsMax: 8 })).success).toBe(true);
  for (const bad of [
    { ...good, weeks: 3 },
    { ...good, days: [one, one] },
    { ...good, days: [{ ...one, exercises: [one.exercises[0], one.exercises[0]] }] },
    { ...good, update: { programId: id, fromWeek: 3 } },
    { ...good, coachId: id },
    withCell({ repsMax: 5 }),
    withCell({ kg: 100.001 }),
    withCell({ kg: 601 }),
    withCell({ sets: 13 }),
  ]) {
    expect(routineSendSchema.safeParse(bad).success, JSON.stringify(bad)).toBe(false);
  }
});

test('al recuperar un respaldo, el ejercicio propio que nombra un programa vuelve y conserva el enlace', () => {
  const empty = () => Object.fromEntries(TABLES.map(({ field }) => [field, [] as Row[]])) as unknown as Copy;
  const copy: Copy = {
    ...empty(),
    userId: 'antes',
    exportedAt: '',
    profile: null,
    exercises: [{ id: 'mio', user_id: 'antes', name: 'Zancada' }],
    programs: [{ id: 'p1', user_id: 'antes', slug: 'coach', status: 'active' }],
    programDays: [{ id: 'd1', program_id: 'p1', prescription: [{ slug: 'propio:mio' }] }],
  };
  const now: Current = { ...empty(), profile: null, library: { exercises: [], foods: [] }, personalRecords: [] };
  const plan = missing(prepare(copy, 'ahora', now.library), now, ['rutinas']);
  const rows = (field: string) => plan.tables.find(({ table }) => table.field === field)!.insert;
  const [exercise] = rows('exercises');
  expect(rows('programDays')[0].prescription).toEqual([{ slug: `propio:${exercise.id}` }]);
});
