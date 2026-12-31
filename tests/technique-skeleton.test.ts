import { describe, expect, test } from 'vitest';
import { steadyFigures, type Figure } from '../lib/technique/skeleton';

/** Muslo y pierna de 80 px, espalda de 100; la rodilla va y viene como en un peso muerto. */
function truth(t: number): Figure {
  const bend = 0.6 + 0.5 * Math.sin(t * 2);
  const ankle = { x: 180, y: 500, sure: 0.7 };
  const knee = { x: ankle.x - 80 * Math.sin(bend * 0.4), y: ankle.y - 80 * Math.cos(bend * 0.4), sure: 0.7 };
  const hip = { x: knee.x + 80 * Math.sin(bend), y: knee.y - 80 * Math.cos(bend), sure: 0.7 };
  const shoulder = { x: hip.x - 100 * Math.sin(bend), y: hip.y - 100 * Math.cos(bend), sure: 0.7 };
  return { t, shoulder, hip, knee, ankle };
}
const times = Array.from({ length: 60 }, (_, i) => i / 10);
const apart = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.hypot(a.x - b.x, a.y - b.y);

describe('esqueleto firme', () => {
  test('lo que ya se veía bien no se mueve', () => {
    const out = steadyFigures(times.map(truth), 1);
    out.forEach((one, i) => {
      for (const part of ['shoulder', 'hip', 'knee', 'ankle'] as const) {
        expect(apart(one[part], truth(times[i])[part])).toBeLessThan(1.5);
      }
    });
  });

  test('con rodilla y tobillo tapados y mal puestos, los devuelve a su lugar', () => {
    const hidden = (t: number) => t > 2 && t < 3;
    const seen = times.map((t) => {
      const one = truth(t);
      if (!hidden(t)) return one;
      const wild = 25 * Math.sin(t * 40);
      return {
        ...one,
        knee: { x: one.knee.x + wild, y: one.knee.y - wild, sure: 0.25 },
        ankle: { x: one.ankle.x + 30, y: one.ankle.y - 40, sure: 0.25 },
      };
    });
    const out = steadyFigures(seen, 1);
    out.forEach((one, i) => {
      if (!hidden(times[i])) return;
      expect(apart(one.knee, truth(times[i]).knee)).toBeLessThan(8);
      expect(apart(one.ankle, truth(times[i]).ankle)).toBeLessThan(4);
      expect(one.knee.sure).toBeGreaterThanOrEqual(0.4);
    });
  });

  test('sin haber visto nunca el pie ni la cadera, no presume que sabe', () => {
    const blind = times.map((t) => {
      const one = truth(t);
      return { ...one, hip: { ...one.hip, sure: 0.2 }, knee: { ...one.knee, sure: 0.2 }, ankle: { ...one.ankle, sure: 0.2 } };
    });
    for (const one of steadyFigures(blind, 1)) {
      expect(Math.max(one.hip.sure, one.knee.sure, one.ankle.sure)).toBeLessThan(0.4);
    }
  });

  test('si se acomoda entre series, el pie no se queda en el lugar de antes', () => {
    const steps = Array.from({ length: 200 }, (_, i) => i / 10).map((t) => {
      const one = truth(t);
      if (t < 10) return one;
      const move = (p: Figure['hip']) => ({ ...p, x: p.x + 60 });
      return { t, shoulder: move(one.shoulder), hip: move(one.hip), knee: move(one.knee), ankle: move(one.ankle) };
    });
    const out = steadyFigures(steps, 1);
    expect(Math.abs(out[50].ankle.x - 180)).toBeLessThan(2);
    expect(Math.abs(out[150].ankle.x - 240)).toBeLessThan(2);
  });
});
