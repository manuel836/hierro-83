import { describe, expect, test } from 'vitest';
import { inRange, NO_ATHLETE, readAthlete, tapeProblem } from '../lib/technique/athlete';
import type { Athlete } from '../lib/technique/types';

const FULL: Athlete = {
  heightCm: 175,
  kneeCm: 50,
  hipCm: 92,
  shoulderCm: 145,
  style: 'sumo',
  competes: true,
  gripCm: 70,
  shouldersCm: 42.5,
  soreShoulder: true,
  soreKnee: true,
};

describe('lo que la persona cuenta de sí', () => {
  test('sin nada guardado, todo vacío y convencional', () => {
    expect(readAthlete(null)).toEqual(NO_ATHLETE);
    expect(NO_ATHLETE).toMatchObject({ heightCm: null, style: 'conventional', competes: false });
  });

  test('ida y vuelta', () => {
    expect(readAthlete(JSON.stringify(FULL))).toEqual(FULL);
  });

  test('un JSON roto o que no es un objeto no truena', () => {
    for (const raw of ['', '{', 'null', '3', '"hola"', '[1,2]', 'true']) {
      expect(readAthlete(raw)).toEqual(NO_ATHLETE);
    }
  });

  test('un tipo equivocado se descarta y lo demás se queda', () => {
    const raw = JSON.stringify({
      ...FULL,
      heightCm: '175',
      style: 'otro',
      competes: 'sí',
      soreKnee: 1,
      gripCm: {},
    });
    expect(readAthlete(raw)).toEqual({
      ...FULL,
      heightCm: null,
      style: 'conventional',
      competes: false,
      soreKnee: false,
      gripCm: null,
    });
  });

  test('fuera de rango se descarta', () => {
    const raw = JSON.stringify({ ...FULL, heightCm: 17, kneeCm: 71, shouldersCm: -40 });
    expect(readAthlete(raw)).toEqual({ ...FULL, heightCm: null, kneeCm: null, shouldersCm: null });
  });

  test('cada medida tiene su rango, con los extremos dentro', () => {
    const ranges = [
      ['heightCm', 120, 220],
      ['kneeCm', 30, 70],
      ['hipCm', 60, 130],
      ['shoulderCm', 100, 190],
      ['gripCm', 30, 110],
      ['shouldersCm', 25, 70],
    ] as const;
    for (const [field, min, max] of ranges) {
      expect([inRange(field, min), inRange(field, max)]).toEqual([true, true]);
      expect([inRange(field, min - 0.1), inRange(field, max + 0.1), inRange(field, NaN)]).toEqual([
        false,
        false,
        false,
      ]);
    }
  });
});

describe('orden de las medidas con cinta', () => {
  const problem =
    'Revisa las medidas: la rodilla va más abajo que la cadera, y la cadera, más abajo que el hombro.';

  test('en orden no avisa', () => {
    expect(tapeProblem(FULL)).toBeNull();
  });

  test('avisa si van en desorden o iguales', () => {
    expect(tapeProblem({ ...FULL, kneeCm: 65, hipCm: 62 })).toBe(problem);
    expect(tapeProblem({ ...FULL, hipCm: 120, shoulderCm: 110 })).toBe(problem);
    expect(tapeProblem({ ...FULL, hipCm: 110, shoulderCm: 110 })).toBe(problem);
  });

  test('con una sin escribir no hay qué comparar', () => {
    expect(tapeProblem({ ...FULL, kneeCm: 65, hipCm: 62, shoulderCm: null })).toBeNull();
  });
});
