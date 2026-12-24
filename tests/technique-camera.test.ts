import { describe, expect, test } from 'vitest';
import { Steady } from '../lib/technique/camera';

const W = 320;
const H = 180;
const BOX = { cx: 160, cy: 60, rx: 20, ry: 20 };

/** Fondo con manchas suaves de semilla fija; `flat` es una pared lisa. */
function wall(flat = false) {
  let seed = 11;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const spots = Array.from({ length: flat ? 0 : 260 }, () => ({
    x: random() * (W + 80) - 40, y: random() * (H + 80) - 40, r: 4 + random() * 9, v: random() * 150 - 75,
  }));
  return (x: number, y: number) => {
    let value = 120;
    for (const s of spots) {
      const d = ((x - s.x) ** 2 + (y - s.y) ** 2) / (s.r * s.r);
      if (d < 6) value += s.v * Math.exp(-d);
    }
    return Math.max(0, Math.min(255, value));
  };
}

/** El fondo corrido (dx, dy); `person` tapa una franja vertical que cambia de lugar. */
function frame(at: (x: number, y: number) => number, dx: number, dy: number, person: number | null = null): Uint8Array {
  const img = new Uint8Array(W * H);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const covered = person !== null && Math.abs(x - person) < 22;
      img[y * W + x] = covered ? 40 + ((x * 7 + y * 3) % 23) : at(x - dx, y - dy);
    }
  }
  return img;
}

const shake = (i: number) => ({ x: 7 * Math.sin(i / 6), y: 5 * Math.sin(i / 4) });

/** Altura del disco en el cuadro `i`: tres sentadillas de 40 px. */
const bar = (i: number) => 60 + 20 * (1 - Math.cos(i / 4));

function follow(count: number, make: (i: number) => Uint8Array) {
  const steady = new Steady(make(0), W, H, BOX);
  for (let i = 0; i < count; i++) steady.add(make(i));
  return steady.shifts(Array.from({ length: count }, (_, i) => bar(i)));
}

/** Manchas pegadas a la barra: la persona o el disco del otro lado. */
function withBody(img: Uint8Array, i: number, from: number, to: number): Uint8Array {
  const pattern = wall();
  const dy = Math.round(bar(i) - bar(0));
  for (let y = 0; y < H; y++) {
    const at = y - dy;
    if (at < 20 || at > 110) continue;
    // Más contraste que el fondo: se lleva los pedazos si solo se elige por textura.
    for (let x = from; x < to; x++) img[y * W + x] = Math.max(0, Math.min(255, 120 + (pattern(x, at) - 120) * 1.6));
  }
  return img;
}

describe('movimiento de la cámara', () => {
  test('sigue el fondo con menos de medio pixel de error', () => {
    const at = wall();
    const shifts = follow(40, (i) => frame(at, shake(i).x, shake(i).y))!;
    expect(shifts).toHaveLength(40);
    shifts.forEach((shift, i) => {
      expect(Math.hypot(shift.x - shake(i).x, shift.y - shake(i).y)).toBeLessThan(0.5);
    });
  });

  test('alguien que pasa caminando no la engaña', () => {
    const at = wall();
    const shifts = follow(40, (i) => frame(at, 0, 0, 20 + i * 2))!;
    for (const shift of shifts) expect(Math.hypot(shift.x, shift.y)).toBeLessThan(0.5);
  });

  test('con pared lisa, la persona que sube y baja no es la cámara', () => {
    const flat = wall(true);
    expect(follow(60, (i) => withBody(frame(flat, 0, 0), i, 8, 100))).toBeNull();
  });

  test('en mano y con la persona ocupando medio cuadro, sigue el fondo', () => {
    const at = wall();
    const shifts = follow(60, (i) => withBody(frame(at, shake(i).x, shake(i).y), i, 20, 95))!;
    expect(shifts).not.toBeNull();
    shifts.forEach((shift, i) => {
      expect(Math.hypot(shift.x - shake(i).x, shift.y - shake(i).y)).toBeLessThan(0.6);
    });
  });

  test('sin un fondo con textura no inventa movimiento', () => {
    expect(follow(20, (i) => frame(wall(true), 0, 0, 40 + i))).toBeNull();
  });
});
