/** Qué copias se conservan. */
import * as fc from 'fast-check';
import { describe, expect, test } from 'vitest';
import { toDrop } from '../lib/backup/keep';
import { addDays, weekStartOf } from '../lib/stats/calendar';

const TODAY = '2026-12-31';
const last = (count: number, today = TODAY) => Array.from({ length: count }, (_, i) => addDays(today, -i));
const kept = (days: string[], today = TODAY) => {
  const gone = new Set(toDrop(days, today));
  return days.filter((day) => !gone.has(day));
};

describe('retención', () => {
  test('7 días, la última de 5 semanas y la última de 12 meses', () => {
    expect(kept(last(400))).toEqual([
      '2026-12-31', '2026-12-30', '2026-12-29', '2026-12-28', '2026-12-27', '2026-12-26', '2026-12-25',
      // Domingos: el del 27 ya está arriba.
      '2026-12-20', '2026-12-13', '2026-12-06',
      '2026-11-30', '2026-10-31', '2026-09-30', '2026-08-31', '2026-07-31', '2026-06-30',
      '2026-05-31', '2026-04-30', '2026-03-31', '2026-02-28', '2026-01-31',
    ]);
  });

  test('cuenta semanas y meses con copia, no de calendario', () => {
    const days = ['2026-12-31', '2025-03-10', '2024-01-05', '2020-06-01'];
    expect(toDrop(days, TODAY)).toEqual([]);
  });

  test('podar cada día deja lo mismo: 400 días seguidos, a lo más 24 y siempre la de hoy', () => {
    let days: string[] = [];
    for (let i = 0; i < 400; i += 1) {
      const today = addDays('2026-01-01', i);
      days = kept([today, ...days], today);
      expect(days.length).toBeLessThanOrEqual(24);
      expect(days).toContain(today);
    }
    expect(new Set(days.map((day) => day.slice(0, 7))).size).toBe(12);
    expect(new Set(days.map(weekStartOf)).size).toBeGreaterThanOrEqual(5);
  });

  test('un día futuro o un nombre raro ni se borra ni ocupa lugar', () => {
    const odd = ['2027-05-01', '2026-02-31', 'hola', ''];
    expect(toDrop([...odd, ...last(400)], TODAY)).toEqual(toDrop(last(400), TODAY));
    expect(toDrop([], TODAY)).toEqual([]);
  });

  test('con cualquier mezcla: nunca quita las 7 más nuevas y nunca deja más de 24', async () => {
    await fc.assert(
      fc.property(fc.uniqueArray(fc.integer({ min: 0, max: 1500 }), { maxLength: 200 }), (ago) => {
        const days = ago.map((n) => addDays(TODAY, -n));
        const left = kept(days);
        expect(left.length).toBeLessThanOrEqual(24);
        for (const day of [...days].sort().reverse().slice(0, 7)) expect(left).toContain(day);
      }),
    );
  });
});
