/** Cuándo toca la revisión única: el entreno marca el paso y la de comida lo espera. */
import * as fc from 'fast-check';
import { describe, expect, test } from 'vitest';
import { addDays } from '../lib/stats/calendar';
import { isOpen, joinStatus, nutritionState, WAIT_DAYS } from '../lib/weekly/due';

const START = '2026-11-02';
const day = (n: number) => addDays(START, n);
/** Estado al día `n`, con una rutina que entrenó hace `ago` días. */
const at = (
  n: number,
  { due = false, ago = 1, reviews = [] as { week: number; decided: boolean }[] } = {},
) => nutritionState(START, reviews, { due, lastDay: day(n - ago) }, day(n));

describe('la de comida', () => {
  test('sin rutina toca cada siete días', () => {
    expect(nutritionState(START, [], null, day(6))).toEqual({ status: 'none', week: null, next: day(7) });
    expect(nutritionState(START, [], null, day(7))).toMatchObject({ status: 'questions', week: 1 });
    expect(nutritionState(START, [], null, day(30))).toMatchObject({ status: 'questions', week: 4 });
  });

  test('con rutina espera a que se cierre la semana de entreno, a lo más seis días', () => {
    expect(at(7)).toEqual({ status: 'none', week: null, next: day(13) });
    expect(at(12)).toEqual({ status: 'none', week: null, next: day(13) });
    expect(at(13)).toMatchObject({ status: 'questions', week: 1 });
    expect(at(9, { due: true })).toMatchObject({ status: 'questions', week: 1 });
  });

  test('no espera a quien dejó de entrenar', () => {
    expect(at(7, { ago: 6 }).status).toBe('none');
    expect(at(7, { ago: 7 }).status).toBe('questions');
    expect(nutritionState(START, [], { due: false, lastDay: null }, day(7)).status).toBe('questions');
  });

  test('lo contestado sin decidir no espera: si solo se guardó el entreno, sigue a la vista', () => {
    expect(at(8, { reviews: [{ week: 1, decided: false }] })).toMatchObject({ status: 'suggestions', week: 1 });
    expect(at(8, { reviews: [{ week: 1, decided: true }] })).toMatchObject({
      status: 'done',
      week: 1,
      next: day(14),
    });
  });

  test('la espera se cuenta desde la última que decidió', () => {
    const reviews = [{ week: 1, decided: true }];
    expect(at(14, { reviews }).status).toBe('none');
    expect(at(19, { reviews }).status).toBe('none');
    expect(at(20, { reviews })).toMatchObject({ status: 'questions', week: 2 });
    // Contestada sin decidir no cuenta: la semana 2 ya va tarde.
    expect(at(14, { reviews: [{ week: 1, decided: false }] }).status).toBe('questions');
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

  /** Vive medio año: cierra cada semana de entreno en `lengths` días y decide el mismo día. */
  function live(offset: number, lengths: number[]) {
    const reviews: { week: number; decided: boolean }[] = [];
    const seen: { n: number; week: number; together: boolean; late: number }[] = [];
    const closes = new Set<number>();
    let n = offset;
    for (const length of lengths) closes.add((n += length));
    const last = Math.max(...closes);
    for (let today = 1; today <= last; today++) {
      const due = closes.has(today);
      const { status, week } = at(today, { due, ago: 1, reviews });
      if (status !== 'questions') continue;
      const before = Math.max(0, ...reviews.map((r) => r.week));
      seen.push({ n: today, week: week!, together: due, late: today - 7 * (before + 1) });
      reviews.push({ week: week!, decided: true });
    }
    return seen;
  }

  test('nunca se pierde, se repite ni tarda más de seis días', async () => {
    await fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 6 }),
        fc.array(fc.integer({ min: 2, max: 14 }), { minLength: 5, maxLength: 26 }),
        (offset, lengths) => {
          const seen = live(offset, lengths);
          for (const { late } of seen) expect(late).toBeLessThanOrEqual(WAIT_DAYS);
          const weeks = seen.map((s) => s.week);
          expect(new Set(weeks).size).toBe(weeks.length);
        },
      ),
      { numRuns: 1000 },
    );
  });

  test('entrenando cada semana, después de la primera siempre van juntas', async () => {
    await fc.assert(
      fc.property(fc.integer({ min: 0, max: 6 }), fc.integer({ min: 6, max: 20 }), (offset, weeks) => {
        const seen = live(offset, Array<number>(weeks).fill(7));
        expect(seen.length).toBeGreaterThanOrEqual(weeks - 2);
        expect(seen.every((s) => s.together)).toBe(true);
      }),
      { numRuns: 200 },
    );
  });
});
