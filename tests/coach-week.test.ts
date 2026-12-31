/** El check-in de cada semana: cuál toca y en qué va cada uno. */
import { describe, expect, test } from 'vitest';
import { cleanCode, dueNow, lastWeeks, readSchedule, setsText, showCode } from '../lib/coach/week';

/** 2026-12-31 es jueves (3); 0 = lunes. */
const TODAY = '2026-12-31';
const ANSWERS = { energy: 'good', soreness: 'none', stress: 'low' } as const;

describe('el que toca', () => {
  test('si el día elegido es hoy, toca hoy', () => {
    expect(dueNow({ day: 3, since: TODAY }, TODAY)).toBe(TODAY);
  });

  test('sigue abierto hasta que llega el siguiente', () => {
    const schedule = { day: 3, since: '2026-12-01' };
    expect(dueNow(schedule, '2027-01-06')).toBe(TODAY);
    expect(dueNow(schedule, '2027-01-07')).toBe('2027-01-07');
  });

  test('antes del primer día elegido no se debe nada', () => {
    expect(dueNow({ day: 0, since: TODAY }, TODAY)).toBeNull();
    expect(dueNow({ day: 0, since: TODAY }, '2027-01-04')).toBe('2027-01-04');
  });

  test('sin horario no toca nada', () => {
    expect(dueNow(readSchedule({}), TODAY)).toBeNull();
    expect(readSchedule(null)).toBeNull();
    expect(readSchedule({ day: 0, since: TODAY })).toEqual({ day: 0, since: TODAY });
  });
});

describe('las últimas semanas', () => {
  test('la de ahora está abierta y las pasadas sin contestar, perdidas', () => {
    const weeks = lastWeeks({ day: 3, since: '2026-12-17' }, [{ due: '2026-12-24', answers: ANSWERS }], TODAY);
    expect(weeks).toEqual([
      { due: TODAY, state: 'open', answers: null },
      { due: '2026-12-24', state: 'answered', answers: ANSWERS },
      { due: '2026-12-17', state: 'missed', answers: null },
    ]);
  });

  test('al cambiar de día, lo contestado se conserva y no se inventan pérdidas antes del cambio', () => {
    const weeks = lastWeeks({ day: 0, since: '2026-12-26' }, [{ due: '2026-12-17', answers: ANSWERS }], TODAY);
    expect(weeks.map(({ due, state }) => [due, state])).toEqual([
      ['2026-12-28', 'open'],
      ['2026-12-17', 'answered'],
    ]);
  });

  test('sin horario solo queda lo contestado, y salen las más nuevas', () => {
    expect(lastWeeks(null, [], TODAY)).toEqual([]);
    expect(lastWeeks(null, [{ due: '2026-12-10', answers: ANSWERS }], TODAY)[0].state).toBe('answered');
    const many = lastWeeks({ day: 3, since: '2026-01-01' }, [], TODAY);
    expect(many).toHaveLength(6);
    expect([many[0].due, many[5].due]).toEqual([TODAY, '2026-11-26']);
  });
});

test('el código se limpia y se muestra en dos partes', () => {
  expect(cleanCode(' abcd-23 45 ')).toBe('ABCD2345');
  expect(showCode('ABCD2345')).toBe('ABCD-2345');
});

test('las series se leen juntas por peso, con lo que le quedaba', () => {
  const set = (kg: number, reps: number, rir: number | null = null) => ({ kg, reps, rir });
  expect(setsText([set(100, 5), set(100, 5), set(102.5, 3, 1), set(100, 8)])).toBe(
    '100\u00a0kg × 5, 5 · 102.5\u00a0kg × 3 (RIR 1) · 100\u00a0kg × 8',
  );
  expect(setsText([set(0, 10, 2), set(0, 8)])).toBe('Sin peso × 10, 8 (RIR 2, –)');
});
