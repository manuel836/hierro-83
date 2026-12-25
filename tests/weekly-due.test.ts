/** Cuándo toca la revisión única: el entreno marca el paso y la de comida lo espera. */
import * as fc from 'fast-check';
import { describe, expect, test } from 'vitest';
import { addDays } from '../lib/stats/calendar';
import {
  EVERY_DAYS, isOpen, joinStatus, nutritionState, SOONEST_DAYS, WAIT_DAYS, type FoodReview,
} from '../lib/weekly/due';

const START = '2026-11-02';
const day = (n: number) => addDays(START, n);
const decided = (week: number, n: number): FoodReview => ({ week, decided: true, answered: true, on: day(n) });
const answered = (week: number, n: number): FoodReview => ({ ...decided(week, n), decided: false });
/** Falló a medias al guardarla. */
const half = (week: number, n: number): FoodReview => ({ ...answered(week, n), answered: false });
/** Estado al día `n`, con una rutina que entrenó hace `ago` días. */
const at = (n: number, { due = false, ago = 1, reviews = [] as FoodReview[] } = {}) =>
  nutritionState(START, reviews, { due, lastDay: day(n - ago) }, day(n));

describe('la de comida', () => {
  test('sin rutina toca a los siete días, y luego siete después de cada una', () => {
    const alone = (n: number, reviews: FoodReview[] = []) => nutritionState(START, reviews, null, day(n));
    expect(alone(6)).toEqual({ status: 'none', week: null, next: day(7) });
    expect(alone(7)).toMatchObject({ status: 'questions', week: 1 });
    expect(alone(30)).toMatchObject({ status: 'questions', week: 4 });
    expect(alone(15, [decided(1, 9)])).toEqual({ status: 'done', week: 1, next: day(16) });
    expect(alone(16, [decided(1, 9)])).toMatchObject({ status: 'questions', week: 2 });
  });

  test('con rutina espera a que se cierre la semana de entreno, a lo más seis días', () => {
    expect(at(7)).toEqual({ status: 'none', week: null, next: day(13) });
    expect(at(12)).toEqual({ status: 'none', week: null, next: day(13) });
    expect(at(13)).toMatchObject({ status: 'questions', week: 1 });
    expect(at(9, { due: true })).toMatchObject({ status: 'questions', week: 1 });
  });

  test('la primera pide una semana completa, aunque el entreno ya se cerrara', () => {
    expect(at(6, { due: true }).status).toBe('none');
  });

  test('si el entreno se cierra un poco antes lo acompaña, pero nunca salen casi seguidas', () => {
    const reviews = [decided(5, 41)];
    expect(at(42, { due: true, reviews })).toMatchObject({ status: 'done', week: 5 });
    expect(at(45, { due: true, reviews }).status).toBe('done');
    expect(at(46, { due: true, reviews })).toMatchObject({ status: 'questions', week: 6 });
    expect(at(46, { reviews }).status).toBe('done');
  });

  test('no espera a quien dejó de entrenar', () => {
    expect(at(7, { ago: 6 }).status).toBe('none');
    expect(at(7, { ago: 7 }).status).toBe('questions');
    expect(nutritionState(START, [], { due: false, lastDay: null }, day(7)).status).toBe('questions');
  });

  test('lo contestado sin decidir sigue a la vista una semana, y luego se pregunta de nuevo', () => {
    expect(at(8, { reviews: [answered(1, 8)] })).toMatchObject({ status: 'suggestions', week: 1 });
    expect(at(14, { reviews: [answered(1, 8)] })).toMatchObject({ status: 'suggestions', week: 1 });
    // Con otro número: la que quedó sin decidir no se reescribe.
    expect(at(15, { reviews: [answered(1, 8)] })).toMatchObject({ status: 'questions', week: 2 });
  });

  test('la que falló a medias se pregunta de nuevo con su mismo número, ese día o después', () => {
    for (const n of [35, 36, 47]) {
      expect(at(n, { due: true, reviews: [decided(4, 28), half(5, 35)] })).toMatchObject({ status: 'questions', week: 5 });
    }
    // Una vieja que ya quedó atrás no regresa.
    expect(at(42, { due: true, reviews: [half(4, 28), decided(5, 35)] })).toMatchObject({ week: 6 });
  });

  test('cada una lleva un número mayor, aunque salgan antes de la semana completa', () => {
    expect(at(19, { due: true, reviews: [decided(2, 14)] })).toMatchObject({ status: 'questions', week: 3 });
  });
});

describe('las dos juntas', () => {
  test('con una sin contestar se pregunta otra vez; lo decidido no la tapa', () => {
    expect(joinStatus(['suggestions', 'questions'])).toBe('questions');
    expect(joinStatus(['done', 'suggestions'])).toBe('suggestions');
    expect(joinStatus(['none', 'done'])).toBe('done');
    expect(joinStatus(['none', 'none'])).toBe('none');
    expect((['none', 'questions', 'suggestions', 'done'] as const).filter(isOpen)).toEqual(['questions', 'suggestions']);
  });

  /**
   * Vive unos meses: cierra cada semana de entreno en `lengths` días, por la tarde, y decide lo que
   * salga en cuanto lo ve. Abre la app en la mañana y en la noche.
   */
  function live(offset: number, lengths: number[]) {
    const reviews: FoodReview[] = [];
    const seen: { n: number; week: number; together: boolean; gap: number }[] = [];
    const closes = new Set<number>();
    let n = offset;
    for (const length of lengths) closes.add((n += length));
    for (let today = 1; today <= n; today++) {
      for (const due of [false, closes.has(today)]) {
        const { status, week } = at(today, { due, ago: 1, reviews });
        if (status !== 'questions') continue;
        const last = reviews.at(-1);
        seen.push({ n: today, week: week!, together: due, gap: today - (last ? seen.at(-1)!.n : 0) });
        reviews.push(decided(week!, today));
      }
    }
    return seen;
  }

  test('ni se pierde, ni sale dos veces casi seguidas, ni tarda más de seis días de más', async () => {
    await fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 6 }),
        fc.array(fc.integer({ min: 2, max: 16 }), { minLength: 5, maxLength: 26 }),
        (offset, lengths) => {
          const seen = live(offset, lengths);
          for (const [i, { gap, week }] of seen.entries()) {
            expect(gap).toBeGreaterThanOrEqual(i === 0 ? EVERY_DAYS : SOONEST_DAYS);
            expect(gap).toBeLessThanOrEqual(EVERY_DAYS + WAIT_DAYS);
            if (i > 0) expect(week).toBeGreaterThan(seen[i - 1].week);
          }
        },
      ),
      { numRuns: 1000 },
    );
  });

  test('entrenando cada semana, aunque se adelante o atrase, van juntas después de la primera', async () => {
    await fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 6 }),
        fc.array(fc.integer({ min: 5, max: 9 }), { minLength: 6, maxLength: 20 }),
        (offset, lengths) => {
          const seen = live(offset, lengths);
          expect(seen.slice(1).every((s) => s.together)).toBe(true);
          expect(seen.length).toBeGreaterThanOrEqual(lengths.length - 2);
        },
      ),
      { numRuns: 500 },
    );
  });
});
