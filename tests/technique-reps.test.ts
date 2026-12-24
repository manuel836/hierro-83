/** De la posición del disco a repeticiones: series fabricadas con medida conocida. */
import * as fc from 'fast-check';
import { describe, expect, test } from 'vitest';
import { analyze, overview, smooth } from '../lib/technique/reps';
import type { Spot } from '../lib/technique/types';

const CM_PER_PX = 0.5;
const FLOOR_PX = 500;

/** Altura en cm a cada segundo: tramos quietos y tramos suaves de una altura a otra. */
type Segment = [seconds: number, toCm: number];

function height(fromCm: number, segments: Segment[], t: number): number {
  let [start, from] = [0, fromCm];
  for (const [seconds, to] of segments) {
    if (t <= start + seconds) return from + ((to - from) * (1 - Math.cos((Math.PI * (t - start)) / seconds))) / 2;
    [start, from] = [start + seconds, to];
  }
  return from;
}

const total = (segments: Segment[]) => segments.reduce((sum, [seconds]) => sum + seconds, 0);

/** Intervalos de 1/30 s; con `irregular`, entre 0.6 y 1.4 veces eso. */
function path(fromCm: number, segments: Segment[], irregular = false): Spot[] {
  const out: Spot[] = [];
  for (let t = 0, i = 0; t <= total(segments); i++) {
    out.push({ t, x: 100, y: FLOOR_PX - height(fromCm, segments, t) / CM_PER_PX, score: 1 });
    t += (irregular ? 1 + 0.4 * Math.sin(i * 2.3) : 1) / 30;
  }
  return out;
}

/** Sentadillas desde de pie: una por cada recorrido. */
const squats = (ranges: number[], seconds = 2): Segment[] => [
  [1, 100],
  ...ranges.flatMap((cm): Segment[] => [
    [seconds / 2, 100 - cm],
    [seconds / 2, 100],
  ]),
  [1, 100],
];

const squat = (segments: Segment[], irregular = false) =>
  analyze(path(100, segments, irregular), CM_PER_PX, 'squat', null);

describe('analyze', () => {
  test('cinco sentadillas de 60 cm', () => {
    const result = squat(squats([60, 60, 60, 60, 60]));
    expect(result.reps).toHaveLength(5);
    for (const rep of result.reps) {
      expect(Math.abs(rep.rangeCm - 60)).toBeLessThanOrEqual(1);
      expect(rep.start).toBeLessThan(rep.low);
      expect(rep.low).toBeLessThanOrEqual(rep.rise);
      expect(rep.rise).toBeLessThan(rep.end);
      expect(rep.upS).toBeCloseTo(rep.end - rep.rise, 6);
      expect(rep.downS).toBeGreaterThan(0.6);
      expect(rep.speed).toBeGreaterThan(0.5);
      expect(rep.peakSpeed).toBeGreaterThan(rep.speed);
      expect(rep.driftCm).toBeCloseTo(0, 6);
      expect(rep.stickPct).toBeNull();
    }
    expect(result.reps[0].low).toBeCloseTo(2, 1);
    expect(result.fps).toBeCloseTo(30, 6);
    expect(result.lift).toBe('squat');
    expect(result.lostAt).toBeNull();
    expect(result.heightCm).toHaveLength(result.speed.length);
    expect(result.sideCm).toHaveLength(result.speed.length);
    expect(Math.max(...result.speed)).toBeGreaterThan(0.5);
    expect(Math.min(...result.speed)).toBeLessThan(-0.5);
  });

  test('con cuadros a ritmo irregular mide igual', () => {
    const steady = squat(squats([60, 60, 60, 60, 60]));
    const uneven = squat(squats([60, 60, 60, 60, 60]), true);
    expect(uneven.reps).toHaveLength(5);
    uneven.reps.forEach((rep, i) => {
      expect(Math.abs(rep.rangeCm - steady.reps[i].rangeCm)).toBeLessThan(0.5);
      expect(Math.abs(rep.speed - steady.reps[i].speed)).toBeLessThan(0.05);
      expect(Math.abs(rep.end - steady.reps[i].end)).toBeLessThan(0.1);
    });
  });

  test('mide el desvío desde que empieza a bajar', () => {
    const spots = path(100, squats([60])).map((s) => ({ ...s, x: s.t > 1.2 && s.t < 1.8 ? 110 : 100 }));
    const [rep] = analyze(spots, CM_PER_PX, 'squat', null).reps;
    expect(rep.driftCm).toBeGreaterThan(4);
  });

  test('los cuadros perdidos no cuentan ni inventan repeticiones', () => {
    const spots = path(100, squats([60, 60, 60])).map((s, i) =>
      i % 40 > 30 ? { ...s, y: i % 2 ? 0 : 900, lost: true } : s,
    );
    const result = analyze(spots, CM_PER_PX, 'squat', 6.5);
    expect(result.reps).toHaveLength(3);
    for (const rep of result.reps) expect(Math.abs(rep.rangeCm - 60)).toBeLessThan(2);
    expect(result.lostAt).toBe(6.5);
  });

  test('si algo tapó el disco a media repetición, su medida queda como dudosa', () => {
    // La segunda va del segundo 3 al 5.
    const spots = path(100, squats([60, 60, 60])).map((s) =>
      s.t > 3.3 && s.t < 3.8 ? { ...s, y: 0, lost: true } : s,
    );
    const result = analyze(spots, CM_PER_PX, 'squat', null);
    expect(result.reps.map((rep) => rep.hidden)).toEqual([false, true, false]);
    // Dos cuadros sin verlo no bastan para dudar.
    const blink = path(100, squats([60])).map((s, i) => (i === 45 || i === 46 ? { ...s, lost: true } : s));
    expect(analyze(blink, CM_PER_PX, 'squat', null).reps[0].hidden).toBe(false);
  });

  test('una medida dudosa no se juzga ni sirve de referencia', () => {
    const result = squat(squats([60, 60, 40]));
    result.reps[2].hidden = true;
    result.reps[0].hidden = false;
    expect(overview(result)).toMatchObject({ short: [], lossPct: null });
    result.reps[2] = { ...result.reps[2], rangeCm: 90 };
    expect(overview(result).bestCm).toBeLessThan(61);
  });

  test('detecta dónde se frena en la subida', () => {
    const segments: Segment[] = [[1, 100], [1, 40], [0.5, 64], [0.5, 66], [0.5, 100], [1, 100]];
    const [rep] = squat(segments).reps;
    expect(rep.stickPct).toBeGreaterThan(30);
    expect(rep.stickPct).toBeLessThan(55);
  });

  test('en banca mide la pausa en el pecho', () => {
    const segments: Segment[] = [[1, 50], [1, 10], [0.8, 10], [1, 50], [1, 50]];
    const [rep] = analyze(path(50, segments), CM_PER_PX, 'bench', null).reps;
    expect(rep.pauseS).toBeGreaterThan(0.5);
    expect(rep.pauseS).toBeLessThan(1.1);
  });

  test('peso muerto: la espera antes del primer jalón no es pausa y la bajada va después', () => {
    const segments: Segment[] = [[3, 0], [1, 50], [0.5, 50], [1, 0], [1, 0], [1, 50], [0.5, 50], [1.5, 0], [1, 0]];
    const { reps } = analyze(path(0, segments), CM_PER_PX, 'deadlift', null);
    expect(reps).toHaveLength(2);
    expect(reps[0].pauseS).toBeNull();
    expect(reps[1].pauseS).toBeGreaterThan(0.5);
    for (const rep of reps) expect(rep.start).toBe(rep.rise);
    expect(reps[0].start).toBeGreaterThan(2.9);
    expect(reps[0].downS).toBeGreaterThan(0.6);
    expect(reps[0].downS).toBeLessThan(1.1);
    expect(reps[1].downS).toBeGreaterThan(1);
    expect(reps[1].downS).toBeLessThan(1.6);
  });

  test('peso muerto: si no se ve la bajada, no la inventa', () => {
    const { reps } = analyze(path(0, [[1, 0], [1, 50], [1, 50]]), CM_PER_PX, 'deadlift', null);
    expect(reps).toHaveLength(1);
    expect(reps[0].downS).toBeNull();
  });

  test.each([
    ['sin cuadros', []],
    ['con un cuadro', path(100, []).slice(0, 1)],
    ['con menos de 8 cuadros', path(100, squats([60])).slice(0, 7)],
    ['quieto', path(100, [[4, 100]])],
    ['todo perdido', path(100, squats([60])).map((s) => ({ ...s, lost: true }))],
    ['con tiempos repetidos', path(100, squats([60])).map((s) => ({ ...s, t: 0 }))],
  ])('%s no hay repeticiones ni NaN', (_, spots) => {
    const result = analyze(spots, CM_PER_PX, 'squat', null);
    expect(result.reps).toEqual([]);
    const numbers = [result.fps, ...result.heightCm, ...result.sideCm, ...result.speed];
    expect(numbers.every(Number.isFinite)).toBe(true);
  });

  test('cuenta exacta con cualquier número, recorrido y ritmo', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 12 }),
        fc.double({ min: 20, max: 80, noNaN: true }),
        fc.double({ min: 1.2, max: 4, noNaN: true }),
        (count, cm, seconds) => {
          expect(squat(squats(Array(count).fill(cm), seconds)).reps).toHaveLength(count);
        },
      ),
    );
  });
});

describe('smooth', () => {
  test('quita el temblor sin retrasar', () => {
    const noisy = Array.from({ length: 90 }, (_, i) => i + (i % 2 ? 1 : -1));
    const clean = smooth(noisy, 30);
    expect(clean).toHaveLength(90);
    for (let i = 15; i < 75; i++) expect(Math.abs(clean[i] - i)).toBeLessThan(0.2);
  });

  test('con menos de 8 valores los deja igual', () => {
    expect(smooth([1, 9, 2], 30)).toEqual([1, 9, 2]);
  });
});

describe('overview', () => {
  test('señala la que se quedó corta', () => {
    const summary = overview(squat(squats([60, 60, 45, 60, 60])));
    expect(summary.short).toEqual([2]);
    expect(summary.bestCm).toBeCloseTo(60, 0);
  });

  test('compara la última con la más rápida', () => {
    const slow = squat([[1, 100], [1, 40], [1, 100], [1, 40], [2, 100], [1, 100]]);
    const summary = overview(slow);
    expect(summary.fastest).toBe(slow.reps[0].speed);
    expect(summary.lossPct).toBeGreaterThan(30);
  });

  test('con una sola no hay pérdida, y sin ninguna todo es cero', () => {
    expect(overview(squat(squats([60]))).lossPct).toBeNull();
    expect(overview(squat([[4, 100]]))).toEqual({ bestCm: 0, fastest: 0, short: [], lossPct: null });
  });
});
