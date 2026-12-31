/** Qué cuadros se le enseñan a la segunda mirada. */
import { describe, expect, test } from 'vitest';
import { shotsOf } from '../lib/technique/shots';
import type { Rep, RunResult } from '../lib/technique/types';

const rep = (start: number, more: Partial<Rep> = {}) =>
  ({ start, low: start + 1, rise: start + 1.5, end: start + 2.5, doubt: null, failed: false, ...more }) as Rep;
/** Medidas desde el segundo 10 del video, a 10 muestras por segundo. */
const run = (reps: Rep[], lift = 'squat', seconds = 20) =>
  ({ from: 10, analysis: { lift, fps: 10, heightCm: Array(seconds * 10 + 1).fill(0), reps } }) as unknown as RunResult;

describe('los cuadros', () => {
  test('abajo, a media subida y arriba de la primera y la última, en segundos del video', () => {
    expect(shotsOf(run([rep(0), rep(3), rep(6)]))).toEqual([
      { rep: 1, moment: 'low', t: 11 },
      { rep: 1, moment: 'mid', t: 12 },
      { rep: 1, moment: 'top', t: 12.65 },
      { rep: 3, moment: 'low', t: 17 },
      { rep: 3, moment: 'mid', t: 18 },
      { rep: 3, moment: 'top', t: 18.65 },
    ]);
  });

  test('en peso muerto, abajo es cuando despega', () => {
    expect(shotsOf(run([rep(0)], 'deadlift'))[0].t).toBe(11.5);
  });

  test('las dudosas y las fallidas no cuentan, y el número es el de la tabla', () => {
    const shots = shotsOf(run([rep(0, { doubt: 'cut' }), rep(3), rep(6, { failed: true })]));
    expect(shots.map((shot) => shot.rep)).toEqual([2, 2, 2]);
    expect(shotsOf(run([rep(0, { doubt: 'hidden' })]))).toEqual([]);
    expect(shotsOf(run([]))).toEqual([]);
  });

  test('arriba no pasa del final de lo medido', () => {
    expect(shotsOf(run([rep(0)], 'squat', 2.6))[2].t).toBeCloseTo(12.6);
  });
});
