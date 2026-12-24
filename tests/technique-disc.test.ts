import { describe, expect, test } from 'vitest';
import { findDisc } from '../lib/technique/disc';
import type { Box } from '../lib/technique/types';

const W = 640;
const H = 360;

/** Escena con un disco que tiene un aro por dentro, sobre un fondo dado. */
function scene(box: Box, background: (x: number, y: number) => number): Uint8Array {
  let seed = 7;
  const noise = () => ((seed = (seed * 16807) % 2147483647) % 9) - 4;
  const img = new Uint8Array(W * H);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const r = Math.hypot((x - box.cx) / box.rx, (y - box.cy) / box.ry);
      const value = r > 1 ? background(x, y) : r > 0.55 ? 60 : r > 0.12 ? 85 : 200;
      img[y * W + x] = Math.max(0, Math.min(255, value + noise()));
    }
  }
  return img;
}

describe('proponer el círculo del disco', () => {
  const box = { cx: 300, cy: 170, rx: 38, ry: 50 };

  test.each([[0, 0], [12, -8], [-14, 10], [9, 15]])('lo encuentra aunque el toque caiga corrido %i, %i', (dx, dy) => {
    const found = findDisc(scene(box, () => 170), W, H, box.cx + dx, box.cy + dy);
    expect(found).not.toBeNull();
    expect(Math.abs(found!.ry / box.ry - 1)).toBeLessThan(0.05);
    expect(Math.abs(found!.rx / box.rx - 1)).toBeLessThan(0.08);
    expect(Math.hypot(found!.cx - box.cx, found!.cy - box.cy)).toBeLessThan(4);
  });

  test('cortado por la orilla del cuadro', () => {
    const cut = { ...box, cy: 32 };
    const found = findDisc(scene(cut, () => 170), W, H, cut.cx, cut.cy);
    expect(found).not.toBeNull();
    expect(Math.abs(found!.ry / cut.ry - 1)).toBeLessThan(0.08);
  });

  test('sin un borde claro no propone nada', () => {
    // Disco oscuro sobre fondo casi igual, con un poste claro a un lado.
    expect(findDisc(scene(box, (x) => (x > 345 && x < 365 ? 190 : 66)), W, H, box.cx, box.cy)).toBeNull();
    expect(findDisc(new Uint8Array(W * H).fill(90), W, H, 300, 170)).toBeNull();
  });
});
