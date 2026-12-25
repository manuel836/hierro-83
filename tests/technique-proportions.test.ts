/** La postura que le toca a cada cuerpo, contra las cifras de la población (ANSUR II). */
import * as fc from 'fast-check';
import { describe, expect, test } from 'vitest';
import { buildFrom, longThigh, pullLean, squatLean } from '../lib/technique/proportions';
import type { Athlete, Build } from '../lib/technique/types';

/** Con la pierna que suele acompañar a ese muslo. */
const body = (thigh: number): Build => ({
  thigh,
  shank: 0.779 + 0.59 * (thigh - 0.766),
  seen: null,
  source: 'video',
});
const squat = { shin: 30, kg: 100, heightCm: 175 };
const NOBODY: Athlete = {
  heightCm: null,
  kneeCm: null,
  hipCm: null,
  shoulderCm: null,
  style: 'conventional',
  competes: false,
  gripCm: null,
  shouldersCm: null,
  soreShoulder: false,
  soreKnee: false,
};

describe('sentadilla', () => {
  test.each([
    // Lo que da el cálculo completo, persona por persona, con las que tienen esa razón.
    [0.64, 30.7],
    [0.7, 34.2],
    [0.766, 37.9],
    [0.83, 41.3],
    [0.89, 45.1],
  ])('con el muslo a %f del torso se inclina %f grados', (thigh, expected) => {
    expect(Math.abs(squatLean(body(thigh), squat) - expected)).toBeLessThan(1.5);
  });

  test('con el tobillo tieso toca inclinarse bastante más', () => {
    const stiff = squatLean(body(0.766), { ...squat, shin: 20 }) - squatLean(body(0.766), squat);
    expect(stiff).toBeGreaterThan(9);
    expect(stiff).toBeLessThan(14);
  });

  test('sin estatura ni kilos usa lo común', () => {
    const usual = squatLean(body(0.766), { shin: 30, kg: null, heightCm: null });
    expect(Math.abs(usual - 37.9)).toBeLessThan(2);
  });
});

describe('peso muerto', () => {
  test.each([
    [0.64, 52.8],
    [0.7, 57.5],
    [0.766, 62.2],
    [0.83, 66.2],
    [0.89, 69.9],
  ])('con el muslo a %f del torso arranca a %f grados', (thigh, expected) => {
    expect(Math.abs(pullLean(body(thigh), 175) - expected)).toBeLessThan(1.5);
  });
});

test('en cualquier cuerpo posible da un ángulo posible, y más muslo es más inclinación', async () => {
  await fc.assert(
    fc.property(
      fc.double({ min: 0.5, max: 1.05, noNaN: true }),
      fc.double({ min: 12, max: 45, noNaN: true }),
      fc.integer({ min: 20, max: 350 }),
      fc.integer({ min: 145, max: 205 }),
      (thigh, shin, kg, heightCm) => {
        const lean = squatLean(body(thigh), { shin, kg, heightCm });
        const pull = pullLean(body(thigh), heightCm);
        expect(lean).toBeGreaterThanOrEqual(0);
        expect(lean).toBeLessThanOrEqual(85);
        expect(pull).toBeGreaterThan(20);
        expect(pull).toBeLessThan(100);
        expect(squatLean(body(thigh + 0.03), { shin, kg, heightCm })).toBeGreaterThanOrEqual(lean);
        expect(squatLean(body(thigh), { shin: shin + 3, kg, heightCm })).toBeLessThanOrEqual(lean);
      },
    ),
  );
});

describe('de dónde salen las proporciones', () => {
  const tape = { ...NOBODY, kneeCm: 48, hipCm: 90, shoulderCm: 143 };

  test('con cinta se usan tal cual', () => {
    const build = buildFrom({ thigh: 40, shank: 42, torso: 50 }, tape)!;
    expect(build.source).toBe('tape');
    expect(build.thigh).toBeCloseTo(42 / 53, 5);
  });

  test('una cinta imposible no gana: se usa el video', () => {
    expect(buildFrom({ thigh: 40, shank: 42, torso: 55 }, { ...tape, hipCm: 60 })?.source).toBe('video');
    expect(buildFrom(null, { ...tape, hipCm: 150 })).toBeNull();
  });

  test('las del video se acercan al promedio, porque el disco tapa el hombro', () => {
    expect(buildFrom({ thigh: 0.718, shank: 0.7, torso: 1 }, NOBODY)!.thigh).toBeCloseTo(0.766, 3);
    const long = buildFrom({ thigh: 0.8, shank: 0.8, torso: 1 }, NOBODY)!.thigh;
    expect(long).toBeGreaterThan(0.8);
    expect(long).toBeLessThan(0.8 * 1.067);
  });

  test('con videos anteriores usa la de en medio: no brinca por uno raro', () => {
    const now = { thigh: 0.8, shank: 0.8, torso: 1 };
    const alone = buildFrom(now, NOBODY)!;
    const steady = buildFrom(now, NOBODY, [0.77, 0.78])!;
    // Lo visto en este video se guarda tal cual, para los que sigan.
    expect(steady.seen).toBeCloseTo(0.8 * (0.766 / 0.718), 5);
    expect(alone.seen).toBe(steady.seen);
    expect(steady.thigh).toBeCloseTo(0.766 + 0.67 * (0.78 - 0.766), 5);
    expect(steady.thigh).toBeLessThan(alone.thigh);
  });

  test('si en este video no se vio, sirven los anteriores; los muy viejos ya no cuentan', () => {
    const build = buildFrom(null, NOBODY, [0.8, 0.8, 0.8, 0.8, 0.8, 0.8, 0.8, 0.8, 0.6, 0.6, 0.6])!;
    expect(build).toMatchObject({ seen: null, source: 'video' });
    expect(build.thigh).toBeCloseTo(0.766 + 0.67 * (0.8 - 0.766), 5);
    expect(buildFrom(null, NOBODY, [3, 0.1])).toBeNull();
  });

  test('sin medidas o con unas imposibles, no hay proporciones', () => {
    expect(buildFrom(null, NOBODY)).toBeNull();
    expect(buildFrom({ thigh: 30, shank: 30, torso: 80 }, NOBODY)).toBeNull();
  });

  test('a cuántos les gana el largo del muslo', () => {
    expect(longThigh(body(0.766))).toBe(5);
    expect(longThigh(body(0.86))).toBe(9);
    expect(longThigh(body(0.67))).toBe(1);
  });
});
