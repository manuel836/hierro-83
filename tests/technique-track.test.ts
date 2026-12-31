/** Seguir el disco: cuadros fabricados en memoria, con ruido de semilla fija. */
import { describe, expect, test } from 'vitest';
import { discWidth, toGray, Tracker, WORK_SIDE, workSize } from '../lib/technique/track';

const W = 160;
const H = 284;
const R = 30;
const BOX = { cx: 80, cy: 90, rx: R, ry: R };

function random(seed: number): () => number {
  let state = seed;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 2 ** 32;
  };
}

/** Fondo quieto: manchas suaves y grano, igual en todos los cuadros. */
const BACKGROUND = (() => {
  const next = random(7);
  return Uint8Array.from({ length: W * H }, (_, i) => {
    const x = i % W;
    const y = Math.floor(i / W);
    return 100 + 25 * Math.sin(x / 11) * Math.sin(y / 17) + (next() - 0.5) * 40;
  });
})();

/** Textura que no se repite al girar ni al recorrerse. */
const texture = (dx: number, dy: number) => {
  const d = Math.hypot(dx, dy);
  if (d < 5) return 230;
  if (d > R - 3) return 25;
  return 120 + 60 * Math.sin(dx / 4 + 1) * Math.cos(dy / 5) + (dx > 6 && dy < -4 ? 50 : 0);
};

interface Scene {
  /** Centro del disco; null si no está. */
  disc: [number, number] | null;
  /** Grano encima de todo, que baja el parecido; amplitud en niveles de gris. */
  noise?: number;
  /** Tapa gris desde esta columna, relativa al centro. */
  coverFrom?: number;
  light?: number;
  /** Cuánto ha girado el disco, en radianes. */
  turn?: number;
  /** Otro disco igual, guardado en el rack. */
  stored?: [number, number];
}

function frame({ disc, noise = 0, coverFrom, light = 1, turn = 0, stored }: Scene): Uint8Array {
  const img = new Uint8Array(W * H);
  const grain = random(99);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      let value = BACKGROUND[y * W + x];
      if (disc) {
        const dx = x - disc[0];
        const dy = y - disc[1];
        const inside = Math.max(0, Math.min(1, R + 0.5 - Math.hypot(dx, dy)));
        const [cos, sin] = [Math.cos(turn), Math.sin(turn)];
        value += (texture(dx * cos + dy * sin, dy * cos - dx * sin) - value) * inside;
        if (coverFrom !== undefined && dx >= coverFrom && dx < R + 4 && Math.abs(dy) < R + 4) {
          value = 160 + (grain() - 0.5) * 20;
        }
      }
      if (stored) {
        const inside = Math.max(0, Math.min(1, R + 0.5 - Math.hypot(x - stored[0], y - stored[1])));
        value += (texture(x - stored[0], y - stored[1]) - value) * inside;
      }
      value += (grain() - 0.5) * noise;
      img[y * W + x] = Math.max(0, Math.min(255, Math.round(value * light)));
    }
  }
  return img;
}

/** El disco baja 60 px y se va 9 de lado en 30 cuadros. */
const at = (i: number): [number, number] => [80 + 9 * Math.sin(i / 10), 90 + 60 * (i / 30)];
const start = () => new Tracker(frame({ disc: at(0) }), W, H, { ...BOX, cx: at(0)[0] });

function follow(scene: (i: number) => Partial<Scene>, tolerance: number) {
  const tracker = start();
  for (let i = 1; i <= 30; i++) {
    const spot = tracker.next(frame({ disc: at(i), ...scene(i) }));
    expect(spot.lost).toBeUndefined();
    expect(Math.hypot(spot.x - at(i)[0], spot.y - at(i)[1])).toBeLessThan(tolerance);
  }
}

describe('Tracker', () => {
  test('sigue un disco que se mueve 60 px con menos de 1 px de error', () => {
    follow(() => ({}), 1);
  });

  test('tapado a la mitad lo sigue y avisa que solo ve una parte', () => {
    const tracker = start();
    let partial = 0;
    for (let i = 1; i <= 30; i++) {
      const covered = i >= 10 && i < 20;
      const spot = tracker.next(frame({ disc: at(i), coverFrom: covered ? 0 : undefined }));
      expect(spot.lost).toBeUndefined();
      expect(Math.hypot(spot.x - at(i)[0], spot.y - at(i)[1])).toBeLessThan(2);
      if (spot.partial) partial++;
    }
    expect(partial).toBeGreaterThan(5);
  });

  test('aguanta que la luz cambie 30 %', () => {
    follow((i) => ({ light: 1 - 0.3 * Math.sin((i / 30) * Math.PI) }), 1);
    follow((i) => ({ light: i < 15 ? 1 : 1.3 }), 1);
  });

  test.each([45, 90])('lo sigue aunque gire %i grados en cada repetición', (degrees) => {
    const move = (i: number) => (1 - Math.cos((2 * Math.PI * i) / 50)) / 2;
    const place = (i: number): [number, number] => [80, 90 + 60 * move(i)];
    const turn = (i: number) => ((degrees * Math.PI) / 180) * (Math.floor(i / 50) + move(i % 50) * 0.5 + (i % 50 > 25 ? 1 - move(i % 50) : 0) * 0.5);
    const tracker = new Tracker(frame({ disc: place(0) }), W, H, { ...BOX, cx: 80 });
    let lost = 0;
    for (let i = 1; i <= 100; i++) {
      const spot = tracker.next(frame({ disc: place(i), turn: turn(i), noise: 6 }));
      if (spot.lost) lost++;
      else expect(Math.hypot(spot.x - place(i)[0], spot.y - place(i)[1])).toBeLessThan(2);
    }
    expect(lost).toBe(0);
  });

  test('si lo tapan, no lo cambia por un disco igual guardado a un lado', () => {
    const stored: [number, number] = [128, 150];
    const place = (i: number): [number, number] => [60, 80 + 70 * ((1 - Math.cos(i / 8)) / 2)];
    const tracker = new Tracker(frame({ disc: place(0), stored }), W, H, { ...BOX, cx: 60, cy: 80 });
    for (let i = 1; i <= 12; i++) tracker.next(frame({ disc: place(i), stored }));
    for (let i = 13; i <= 30; i++) expect(tracker.next(frame({ disc: null, stored })).lost).toBe(true);
    const back = [31, 32, 33, 34].map((i) => tracker.next(frame({ disc: place(i), stored })));
    expect(back[3].lost).toBeUndefined();
    expect(Math.abs(back[3].x - 60)).toBeLessThan(2);
  });

  test('mientras no lo ve, supone la posición con la velocidad que llevaba', () => {
    const tracker = start();
    let seen = { x: 0, y: 0 };
    for (let i = 1; i <= 10; i++) seen = tracker.next(frame({ disc: at(i) }));
    const guesses = [11, 12, 13].map(() => tracker.next(frame({ disc: null })));
    expect(guesses.every((g) => g.lost)).toBe(true);
    expect(guesses[0].y - seen.y).toBeCloseTo(2, 0);
    expect(guesses[1].y - guesses[0].y).toBeCloseTo(2, 0);
    expect(guesses[2].y - guesses[1].y).toBeCloseTo(2, 0);

    // Vuelve a creerle cuando lo confirma en tres cuadros.
    const back = [14, 15, 16].map((i) => tracker.next(frame({ disc: at(i) })));
    expect(back.map((spot) => spot.lost)).toEqual([true, true, undefined]);
    expect(Math.hypot(back[2].x - at(16)[0], back[2].y - at(16)[1])).toBeLessThan(1);
  });

  test('si el disco gira y la punta de la barra se corre, no lo pierde mientras se vea completo', () => {
    // Como en un peso muerto grabado de cerca: la punta sobresale y se mueve sobre el disco.
    const tracker = start();
    let worst = 0;
    let lost = 0;
    for (let i = 1; i <= 90; i++) {
      const y = 90 + 80 * Math.sin((i / 90) * Math.PI);
      const img = frame({ disc: [80, y], turn: i * 0.14, noise: 8 });
      const tip = { x: 80 + 13 * Math.sin(i / 4), y: y + 15 * Math.cos(i / 4) };
      for (let dy = -13; dy <= 13; dy++) {
        for (let dx = -13; dx <= 13; dx++) {
          if (Math.hypot(dx, dy) < 13) img[Math.round(tip.y + dy) * W + Math.round(tip.x + dx)] = 245;
        }
      }
      const spot = tracker.next(img);
      if (spot.lost) lost++;
      worst = Math.max(worst, Math.hypot(spot.x - 80, spot.y - y));
    }
    expect(lost).toBe(0);
    expect(worst).toBeLessThan(5);
  });

  test('siguiendo solo un pedazo del disco, no se acomoda a una orilla que no tiene', () => {
    // Así se alinean los cuadros al buscar el disco: un corrimiento aquí deja el anillo chico.
    const tracker = new Tracker(frame({ disc: [80, 90] }), W, H, { cx: 80, cy: 90, rx: 12, ry: 12 }, false);
    for (let i = 1; i <= 40; i++) {
      const spot = tracker.next(frame({ disc: [80, 90 + i], noise: 25 }));
      expect(Math.hypot(spot.x - 80, spot.y - 90 - i)).toBeLessThan(1.5);
    }
  });

  test('perdido, no se cuelga de algo parecido que asoma en la orilla', () => {
    const tracker = start();
    for (let i = 1; i <= 10; i++) tracker.next(frame({ disc: at(i) }));
    const edge: [number, number] = [at(12)[0], H - 6];
    for (let i = 0; i < 20; i++) expect(tracker.next(frame({ disc: edge, noise: 6 })).lost).toBe(true);
  });

  test('marcado con el centro abajo del cuadro, lo sigue sin recortarlo a la imagen', () => {
    // Cortado al inicio: baja un poco más y luego sube hasta verse completo.
    const cy = (i: number) => (i <= 6 ? H + 4 + i : H + 10 - 5 * (i - 6));
    const tracker = new Tracker(frame({ disc: [80, cy(0)] }), W, H, { ...BOX, cy: cy(0) });
    for (let i = 1; i <= 30; i++) {
      const spot = tracker.next(frame({ disc: [80, cy(i)] }));
      expect(spot.lost).toBeUndefined();
      expect(Math.abs(spot.y - cy(i))).toBeLessThan(2);
    }
  });

  test('perdido mucho rato, la suposición no se sale del cuadro', () => {
    const tracker = start();
    for (let i = 1; i <= 10; i++) tracker.next(frame({ disc: at(i) }));
    const empty = frame({ disc: null });
    for (let i = 0; i < 150; i++) {
      const spot = tracker.next(empty);
      expect(spot.lost).toBe(true);
      expect(spot.x).toBeGreaterThanOrEqual(0);
      expect(spot.x).toBeLessThan(W);
      expect(spot.y).toBeLessThan(H);
    }
  });

  test('un parecido a medias vale mientras lo sigue, pero no para volver a engancharse', () => {
    const still: [number, number] = [BOX.cx, BOX.cy];
    const faint = frame({ disc: still, noise: 240 });
    const after = (hidden: number) => {
      const tracker = new Tracker(frame({ disc: still }), W, H, BOX);
      for (let i = 0; i < hidden; i++) tracker.next(frame({ disc: null }));
      return tracker.next(faint);
    };
    const following = after(0);
    expect(following.score).toBeGreaterThan(0.45);
    expect(following.score).toBeLessThan(0.7);
    expect(following.lost).toBeUndefined();
    // Al poste del rack también se parece a medias: ya perdido, no basta.
    expect(after(1).lost).toBe(true);
    expect(after(12).lost).toBe(true);
  });
});

describe('discWidth', () => {
  test.each([0.7, 0.85, 1])('mide una elipse de proporción %s', (ratio) => {
    const next = random(3);
    const [width, height, cx, cy, ry] = [320, 180, 160, 90, 60];
    const img = Uint8Array.from({ length: width * height }, (_, i) => {
      const x = (i % width) - cx;
      const y = Math.floor(i / width) - cy;
      const inside = (x / (ratio * ry)) ** 2 + (y / ry) ** 2 <= 1;
      return (inside ? 40 : 150) + (next() - 0.5) * 30;
    });
    const rx = discWidth(img, width, height, cx, cy, ry);
    expect(Math.abs(rx / ry - ratio)).toBeLessThanOrEqual(0.06);
  });
});

describe('imagen de trabajo', () => {
  test('el lado largo queda en 640, en enteros', () => {
    expect(WORK_SIDE).toBe(640);
    expect(workSize(1920, 1080)).toEqual({ width: 640, height: 360, scale: 1 / 3 });
    expect(workSize(1080, 1920)).toEqual({ width: 360, height: 640, scale: 1 / 3 });
    expect(workSize(848, 478)).toEqual({ width: 640, height: 361, scale: 640 / 848 });
  });

  test('toGray llena la salida con la luminancia', () => {
    const rgba = Uint8ClampedArray.from([255, 255, 255, 255, 0, 0, 0, 255, 255, 0, 0, 255]);
    const out = new Uint8Array(3);
    expect(toGray(rgba, out)).toBe(out);
    expect([...out]).toEqual([255, 0, 76]);
  });
});
