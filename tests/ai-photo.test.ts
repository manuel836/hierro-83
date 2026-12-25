/** Recortar y partir la foto de un ticket. */
import * as fc from 'fast-check';
import { describe, expect, test } from 'vitest';
import { bandsOf, MAX_BANDS, paperColumns } from '../lib/ai/photo';

const W = 160;
const H = 200;
/** Una foto con el papel claro entre dos columnas. */
const photo = (from: number, to: number, paper: number, table: number, noise = 0) =>
  Uint8Array.from({ length: W * H }, (_, i) => {
    const x = i % W;
    const base = x >= from && x < to ? paper : table;
    // Los renglones impresos oscurecen parte del papel.
    const ink = x >= from + 6 && x < to - 6 && Math.floor(i / W) % 8 < 2 ? 110 : 0;
    return Math.max(0, Math.min(255, base - ink + ((i * 7919) % (noise * 2 + 1)) - noise));
  });

describe('recortar al papel', () => {
  test('sobre una mesa oscura se queda con el ticket y un margen', () => {
    const [left, right] = paperColumns(photo(50, 110, 225, 80, 12), W, H);
    expect(left).toBeCloseTo(50 / W - 0.05, 1);
    expect(right).toBeCloseTo(110 / W + 0.05, 1);
    expect(left).toBeLessThan(50 / W);
    expect(right).toBeGreaterThan(110 / W);
  });

  test.each([
    ['mesa blanca', photo(50, 110, 230, 215, 8)],
    ['el ticket llena la foto', photo(4, 156, 225, 80, 8)],
    ['foto lisa', photo(0, W, 128, 128)],
    ['un reflejo delgado', photo(70, 80, 250, 60)],
  ])('%s: no recorta', (_, light) => {
    expect(paperColumns(light, W, H)).toEqual([0, 1]);
  });
});

describe('sombra a lo largo del ticket', () => {
  /** Papel de 40 a 120; desde `edge`, en sombra. La mesa es oscura. */
  const shaded = (edge: number, shadow: number, side: 'right' | 'left' = 'right') =>
    Uint8Array.from({ length: W * H }, (_, i) => {
      const x = side === 'right' ? i % W : W - 1 - (i % W);
      const noise = ((i * 7919) % 11) - 5;
      if (x < 40 || x >= 120) return 60 + noise;
      const ink = Math.floor(i / W) % 8 < 2 && x % 5 < 3 ? 60 : 0;
      return (x < edge ? 225 : shadow) - ink + noise;
    });

  test.each([
    ['media sombra a la derecha', 80, 120, 'right'],
    ['media sombra a la izquierda', 80, 120, 'left'],
    ['un tercio, más clara', 95, 140, 'right'],
    ['un tercio, muy oscura', 95, 100, 'right'],
    ['sombra suave', 80, 170, 'right'],
  ] as const)('%s: nunca corta la columna de precios', (_, edge, shadow, side) => {
    const [left, right] = paperColumns(shaded(edge, shadow, side), W, H);
    expect(left).toBeLessThanOrEqual(40 / W);
    expect(right).toBeGreaterThanOrEqual(120 / W);
  });
});

describe('partir en bandas', () => {
  test('una foto normal va entera; un ticket largo, en pedazos que se traslapan', () => {
    expect(bandsOf(1000, 1200)).toEqual([[0, 1]]);
    const bands = bandsOf(960, 2372);
    expect(bands).toHaveLength(2);
    expect(bandsOf(600, 1600)).toHaveLength(3);
    expect(bands[0][1]).toBeGreaterThan(bands[1][0]);
  });

  test('tres fotos largas caben en una consulta', () => {
    const most = Math.floor(MAX_BANDS / 3);
    expect(bandsOf(600, 3000)).toHaveLength(5);
    expect(bandsOf(600, 3000, most).length * 3).toBeLessThanOrEqual(MAX_BANDS);
  });

  test('con cualquier medida cubren toda la foto y son pocas', async () => {
    const size = fc.integer({ min: 200, max: 9000 });
    await fc.assert(
      fc.property(size, size, fc.integer({ min: 1, max: 9 }), (w, h, most) => {
        const bands = bandsOf(w, h, most);
        expect(bands.length).toBeLessThanOrEqual(Math.min(5, most));
        expect(bands[0][0]).toBe(0);
        expect(bands.at(-1)![1]).toBe(1);
        for (let i = 1; i < bands.length; i += 1) expect(bands[i][0]).toBeLessThan(bands[i - 1][1]);
      }),
    );
  });
});
