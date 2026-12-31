import { describe, expect, test } from 'vitest';
import { DiscFinder } from '../lib/technique/disc';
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

/** Lo que se halla tocando (x, y) en el primer cuadro y mirando los que siguen. */
function find(frames: Uint8Array[], x: number, y: number): Box | null {
  const finder = new DiscFinder(frames[0], W, H, x, y);
  for (const frame of frames.slice(1)) if (!finder.add(frame)) break;
  return finder.find();
}

describe('proponer el círculo del disco', () => {
  const box = { cx: 300, cy: 170, rx: 38, ry: 50 };

  test.each([[0, 0], [12, -8], [-14, 10], [9, 15]])('lo encuentra aunque el toque caiga corrido %i, %i', (dx, dy) => {
    const found = find([scene(box, () => 170)], box.cx + dx, box.cy + dy);
    expect(found).not.toBeNull();
    expect(Math.abs(found!.ry / box.ry - 1)).toBeLessThan(0.05);
    expect(Math.abs(found!.rx / box.rx - 1)).toBeLessThan(0.08);
    expect(Math.hypot(found!.cx - box.cx, found!.cy - box.cy)).toBeLessThan(4);
  });

  test('cortado por la orilla del cuadro', () => {
    const cut = { ...box, cy: 32 };
    const found = find([scene(cut, () => 170)], cut.cx, cut.cy);
    expect(found).not.toBeNull();
    expect(Math.abs(found!.ry / cut.ry - 1)).toBeLessThan(0.08);
  });

  test('sin un borde claro no propone nada', () => {
    // Disco oscuro sobre fondo casi igual, con un poste claro a un lado.
    expect(find([scene(box, (x) => (x > 345 && x < 365 ? 190 : 66))], box.cx, box.cy)).toBeNull();
    expect(find([new Uint8Array(W * H).fill(90)], 300, 170)).toBeNull();
  });
});

describe('con la barra en movimiento sobre un fondo con textura', () => {
  /** Manchas de 8 px: como paredes, discos guardados y ropa. */
  const wall = (x: number, y: number) => 60 + ((((x >> 3) * 73 + (y >> 3) * 151) ^ ((x >> 3) * (y >> 3))) % 13) * 12;
  const drop = (start: Box, travel: number) =>
    Array.from({ length: 30 }, (_, i) => ({ ...start, cy: start.cy + travel * Math.sin((Math.PI * i) / 29) }));

  test.each([
    ['de perfil', { cx: 300, cy: 100, rx: 50, ry: 50 }],
    ['angosto, casi de frente', { cx: 300, cy: 120, rx: 21, ry: 70 }],
    ['grande, de cerca', { cx: 320, cy: 130, rx: 115, ry: 115 }],
    ['cortado por la orilla en el primer cuadro', { cx: 300, cy: 25, rx: 55, ry: 55 }],
  ])('%s', (_, start: Box) => {
    const found = find(drop(start, 150).map((at) => scene(at, wall)), start.cx, start.cy);
    expect(found).not.toBeNull();
    expect(Math.abs(found!.ry / start.ry - 1)).toBeLessThan(0.06);
    expect(Math.abs(found!.rx / start.rx - 1)).toBeLessThan(0.12);
    expect(Math.hypot(found!.cx - start.cx, found!.cy - start.cy)).toBeLessThan(6);
  });

  test('sin movimiento ni borde no propone nada', () => {
    const still = new Uint8Array(W * H).fill(90);
    expect(find(Array.from({ length: 10 }, () => still), 300, 170)).toBeNull();
  });
});
