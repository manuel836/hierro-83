import { describe, expect, test } from 'vitest';
import { monthGrid, shiftMonth, toLocalDate, weekStartOf, weekStreak, dateParam } from '../lib/stats/calendar';
import { dots, liftTrend, totalOf } from '../lib/stats/powerlifting';
import { setGroups, volumeLevel, weeklySetsByGroup } from '../lib/stats/volume';

describe('calendario', () => {
  test('fecha local de México', () => {
    expect(toLocalDate('2026-11-01T05:00:00Z')).toBe('2026-10-31');
  });

  test('semana de lunes a domingo y rejilla del mes', () => {
    expect(weekStartOf('2026-12-20')).toBe('2026-12-14');
    expect(weekStartOf('2026-12-21')).toBe('2026-12-21');
    const grid = monthGrid('2026-12');
    expect(grid[0]).toEqual([null, '2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04', '2026-12-05', '2026-12-06']);
    expect(grid.flat().filter(Boolean)).toHaveLength(31);
    expect(shiftMonth('2026-12', 1)).toBe('2027-01');
    expect(shiftMonth('2026-01', -1)).toBe('2025-12');
  });

  test('racha: la semana en curso vacía no la rompe; una semana saltada sí', () => {
    const today = '2026-12-23';
    expect(weekStreak([], today)).toBe(0);
    expect(weekStreak(['2026-12-15', '2026-12-08', '2026-12-09'], today)).toBe(2);
    expect(weekStreak(['2026-12-22', '2026-12-15'], today)).toBe(2);
    expect(weekStreak(['2026-12-08'], today)).toBe(0);
    expect(weekStreak(['2026-12-22', '2026-12-08'], today)).toBe(1);
  });
});

describe('volumen', () => {
  test('cada grupo cuenta una vez con el valor más alto', () => {
    const groups = setGroups({
      primary_muscles: ['latissimus_dorsi', 'rhomboids'],
      secondary_muscles: ['trapezius', 'biceps_brachii', 'brachialis'],
    });
    expect(Object.fromEntries(groups)).toEqual({ espalda: 1, 'bíceps': 0.5 });
  });

  test('ejercicio propio: usa muscle_groups; «piernas» es cuádriceps', () => {
    const groups = setGroups({ primary_muscles: [], muscle_groups: ['piernas', 'biceps', 'otro'] });
    expect(Object.fromEntries(groups)).toEqual({ 'cuádriceps': 1, 'bíceps': 1 });
  });

  test('por semana, sin calentamiento y con semanas vacías', () => {
    const exercises = new Map([
      ['press', { primary_muscles: ['pectoralis_major'], secondary_muscles: ['triceps_brachii'] }],
    ]);
    const set = (date: string, isWarmup = false) => ({ exerciseId: 'press', date, isWarmup });
    expect(
      weeklySetsByGroup(
        [set('2026-12-21'), set('2026-12-23'), set('2026-12-23', true), set('2026-11-01')],
        exercises,
        ['2026-12-14', '2026-12-21'],
      ),
    ).toEqual([
      { weekStart: '2026-12-14', groups: {} },
      { weekStart: '2026-12-21', groups: { pecho: 2, 'tríceps': 1 } },
    ]);
  });

  test('niveles', () => {
    expect([0, 3.5, 4, 10, 10.5, 18, 18.5].map(volumeLevel)).toEqual([
      'bajo el mínimo',
      'bajo el mínimo',
      'eficiente',
      'eficiente',
      'alto',
      'alto',
      'muy alto',
    ]);
  });
});

describe('powerlifting', () => {
  test('mejor estimado por día; fuera de 1–10 reps no cuenta', () => {
    expect(
      liftTrend([
        { date: '2026-12-02', weightKg: 100, reps: 5 }, // 100*36/32 = 112.5
        { date: '2026-12-02', weightKg: 100, reps: 1 },
        { date: '2026-12-01', weightKg: 90, reps: 10 }, // 90*36/27 = 120
        { date: '2026-12-03', weightKg: 60, reps: 12 },
      ]),
    ).toEqual([
      { date: '2026-12-01', kg: 120 },
      { date: '2026-12-02', kg: 112.5 },
    ]);
  });

  test('total solo con los tres levantamientos', () => {
    const p = (kg: number) => [{ date: '2026-12-01', kg }];
    expect(totalOf({ squat: p(200), bench: p(140), deadlift: [] })).toBeNull();
    expect(totalOf({ squat: p(220), bench: p(140), deadlift: p(240) })?.kg).toBe(600);
  });

  test('DOTS con valores calculados a mano', () => {
    // Hombre 100 kg: denominador 812.326879.
    expect(dots(600, 100, 'male')).toBeCloseTo(300000 / 812.326879, 6);
    // Mujer 60 kg: denominador 451.0414266.
    expect(dots(350, 60, 'female')).toBeCloseTo(175000 / 451.0414266, 6);
  });

  test('peso corporal acotado', () => {
    expect(dots(500, 30, 'male')).toBe(dots(500, 40, 'male'));
    expect(dots(500, 250, 'male')).toBe(dots(500, 210, 'male'));
    expect(dots(300, 180, 'female')).toBe(dots(300, 150, 'female'));
  });
});

describe('dateParam', () => {
  test('acepta solo fechas que existen', () => {
    expect(dateParam('2026-12-27')).toBe('2026-12-27');
    for (const bad of [null, undefined, '', '2026-02-31', '2026-13-01', '27/12/2026', '2026-12-27T00:00']) {
      expect(dateParam(bad), String(bad)).toBeNull();
    }
  });
});
