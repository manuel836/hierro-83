/** El cuerpo dibujado entre una postura y la siguiente, y los archivos que lo reconocen. */
import { describe, expect, test } from 'vitest';
import litert from '@litertjs/core/package.json';
import { skeletonAt } from '../lib/technique/figure';
import { gradeDepth } from '../lib/technique/notes';
import { LITERT_PATH } from '../lib/technique/pose';
import type { Skeleton } from '../lib/technique/types';

const at = (t: number, x: number, knee: Skeleton['knee'] = { x, y: 50 }): Skeleton => ({
  t,
  shoulder: { x, y: 10 },
  hip: { x, y: 30 },
  knee,
  ankle: { x, y: 70 },
  toe: { x: x + 10, y: 72 },
});

describe('entre dos posturas', () => {
  test('va a medio camino', () => {
    const now = skeletonAt([at(1, 100), at(1.2, 120)], 1.05)!;
    expect(now.hip!.x).toBeCloseTo(105, 6);
    expect(now.hip!.y).toBeCloseTo(30, 6);
    expect(now.toe!.x).toBeCloseTo(115, 6);
  });

  test('justo en una postura, es esa', () => {
    const all = [at(1, 100), at(1.2, 120), at(1.4, 90)];
    expect(skeletonAt(all, 1)!.hip!.x).toBe(100);
    expect(skeletonAt(all, 1.4)!.hip!.x).toBeCloseTo(90, 6);
    // Aunque antes no se viera.
    expect(skeletonAt([at(1, 100, null), at(1.2, 120)], 1.2)!.knee!.x).toBe(120);
  });

  test('si una articulación falta en una sola postura, se une entre sus vecinas', () => {
    const all = [at(1, 100), at(1.1, 110, null), at(1.2, 120)];
    expect(skeletonAt(all, 1.05)!.knee!.x).toBeCloseTo(105, 6);
    expect(skeletonAt(all, 1.1)!.knee!.x).toBeCloseTo(110, 6);
    expect(skeletonAt(all, 1.15)!.knee!.x).toBeCloseTo(115, 6);
  });

  test('lo que no se vio más de 0.6 s no se dibuja; lo demás sí', () => {
    const all = [at(1, 100), at(1.3, 110, null), at(1.5, 120, null), at(1.7, 130)];
    const now = skeletonAt(all, 1.4)!;
    expect(now.knee).toBeNull();
    expect(now.ankle!.x).toBeCloseTo(115, 6);
    expect(skeletonAt([at(1, 100), at(1.2, 120, null)], 1.1)!.knee).toBeNull();
  });

  test('fuera de lo medido, o con un hueco largo, nada', () => {
    const all = [at(1, 100), at(2, 120)];
    expect(skeletonAt(all, 1.5)!.hip).toBeNull();
    expect(skeletonAt(all, 2.1)).toBeNull();
    expect(skeletonAt([], 1)).toBeNull();
  });
});

test('a menos de 5 grados del paralelo no se afirma que llegó ni que le faltó', () => {
  expect([12, 5, 4.9, 0, -4.9, -5, -20].map(gradeDepth)).toEqual([
    'good',
    'good',
    'close',
    'close',
    'close',
    'high',
    'high',
  ]);
});

test('la ruta de los programas lleva la versión instalada: el teléfono los guarda para siempre', () => {
  expect(LITERT_PATH).toBe(`/pose/litert-${litert.version}/`);
});
