/** Ángulos del cuerpo: una persona articulada de medidas conocidas, vista de lado y con un disco enfrente. */
import { describe, expect, test } from 'vitest';
import { NO_ATHLETE } from '../lib/technique/athlete';
import { measureBody, type Pose } from '../lib/technique/body';
import { analyze } from '../lib/technique/reps';
import type { Athlete, Lift, Spot } from '../lib/technique/types';

const FPS = 30;
const H = 640;
const W = 360;
/** Centímetros. La pierna completa es 0.446 de la estatura, como la ve el modelo. */
const LONG = { shank: 43, thigh: 42, torso: 52, foot: 26 };
const HEIGHT_CM = (LONG.shank + LONG.thigh) / 0.446;

const rad = (degrees: number) => (degrees * Math.PI) / 180;

interface Posture {
  /** Espinilla y espalda desde la vertical; muslo sobre la horizontal (90, de pie). */
  shin: number;
  thigh: number;
  lean: number;
}

interface Scene {
  lift?: Lift;
  /** La postura en cada momento. */
  at: (t: number) => Posture;
  seconds: number;
  facing?: 1 | -1;
  /** Grados que la cámara se sale de lado: positivos, ve un poco el frente de quien mira a la derecha. */
  turned?: number;
  /** Error de cada punto, en centímetros. */
  noise?: number;
  /** Confianza de un punto en un momento. */
  sure?: (joint: string, t: number) => number;
  /** Confianza de la pierna del otro lado. */
  farSure?: number;
  /** Centímetros que se corren los pies que ve el modelo. */
  feetOff?: number;
  /** Centímetros que está más allá, antes de acomodarse. */
  walkedCm?: (t: number) => number;
  /** Cuánto se corre la cámara, en pixeles. */
  camera?: (t: number) => number;
  athlete?: Partial<Athlete>;
}

/** Cada articulación: sus puntos del modelo (izquierdo y derecho) y a cuántos centímetros del centro va. */
const NAMES: Record<string, [number, number, number]> = {
  shoulder: [5, 6, 17],
  hip: [11, 12, 9],
  knee: [13, 14, 14],
  ankle: [15, 16, 14],
  toe: [20, 21, 14],
  heel: [24, 25, 14],
};
/** Del centro de la barra al disco, y de la cámara a la persona. */
const PLATE_CM = 62;
const CAMERA_CM = 350;

function random(seed: number) {
  let state = seed;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 2 ** 32 - 0.5;
  };
}

function measure(scene: Scene) {
  const { lift = 'squat', at, seconds, facing = 1, turned = 0, noise = 0, feetOff = 0, camera = () => 0 } = scene;
  const next = random(11);
  const zoom = 1.7 * CAMERA_CM;
  /** Una cámara de verdad: lo cercano se ve más grande. `z` va hacia ella. */
  const place = (x: number, y: number, z: number) => {
    const across = facing * x * Math.cos(rad(turned)) + z * Math.sin(rad(turned));
    const far = CAMERA_CM + facing * x * Math.sin(rad(turned)) - z * Math.cos(rad(turned));
    return { x: W / 2 + (zoom * across) / far, y: H / 2 + (zoom * (90 - y)) / far, far };
  };

  const body = (t: number) => {
    const { shin, thigh, lean } = at(t);
    const ankle = { x: -8, y: 8 };
    const knee = { x: ankle.x + LONG.shank * Math.sin(rad(shin)), y: ankle.y + LONG.shank * Math.cos(rad(shin)) };
    const hip = { x: knee.x - LONG.thigh * Math.cos(rad(thigh)), y: knee.y + LONG.thigh * Math.sin(rad(thigh)) };
    const up = (angle: number) => ({
      x: hip.x + LONG.torso * Math.sin(rad(angle)),
      y: hip.y + LONG.torso * Math.cos(rad(angle)),
    });
    return {
      shoulder: up(lean),
      hip,
      knee,
      ankle,
      toe: { x: -14 + LONG.foot + feetOff, y: 1 },
      heel: { x: -14 + feetOff, y: 2 },
      // En la espalda, atrás del hombro; en peso muerto cuelga de los brazos.
      bar: lift === 'squat' ? up(lean - 3) : { x: -1, y: up(lean).y - 62 },
    };
  };

  const path: Spot[] = Array.from({ length: Math.round(seconds * FPS) }, (_, i) => {
    const t = i / FPS;
    const { bar } = body(t);
    const seen = place(bar.x, bar.y, PLATE_CM);
    return { t, x: seen.x + camera(t), y: seen.y, score: 1, camX: camera(t), camY: 0 };
  });
  const start = body(0).bar;
  const radius = (zoom * 22.5) / place(start.x, start.y, PLATE_CM).far;
  const box = { cx: path[0].x, cy: path[0].y, rx: radius * Math.cos(rad(turned)), ry: radius };
  const analysis = analyze(path, 45 / (2 * radius), lift, null);
  const poses: Pose[] = [];
  for (let frame = 0; frame < path.length; frame += 3) {
    const { t } = path[frame];
    const points = new Float32Array(26 * 3);
    const now = body(t);
    for (const [name, [left, right, wide]] of Object.entries(NAMES)) {
      const joint = now[name as 'hip'];
      // Quien mira a la derecha del cuadro enseña su lado derecho.
      const [near, far] = facing > 0 ? [right, left] : [left, right];
      for (const [index, z] of [[near, wide], [far, -wide]]) {
        const seen = place(joint.x + (scene.walkedCm?.(t) ?? 0) + next() * 2 * noise, joint.y + next() * 2 * noise, z);
        const sure = scene.sure?.(name, t) ?? 0.6;
        points.set([seen.x + camera(t), seen.y, z > 0 ? sure : Math.min(sure, scene.farSure ?? 0.6)], index * 3);
      }
    }
    poses.push({ frame, points });
  }
  const athlete = { ...NO_ATHLETE, heightCm: HEIGHT_CM, ...scene.athlete };
  return { ...measureBody({ poses, path, analysis, box, discCm: 45, athlete, height: H }), analysis };
}

/** Tres sentadillas con un segundo de pie entre una y otra; `long`: segundos de bajada y subida. */
function squats(
  bottom: Posture,
  { long = 2.4, lean }: { long?: number; lean?: (part: number, going: 'down' | 'up') => number } = {},
): Pick<Scene, 'at' | 'seconds'> {
  const seconds = 1 + 3 * (long + 1);
  return {
    seconds,
    at: (t) => {
      const u = (t - 1) % (long + 1);
      const moving = t >= 1 && u < long;
      // De 0, de pie, a 1, abajo.
      const part = moving ? (1 - Math.cos((2 * Math.PI * u) / long)) / 2 : 0;
      const mix = (from: number, to: number) => from + (to - from) * part;
      return {
        shin: mix(5, bottom.shin),
        thigh: mix(88, bottom.thigh),
        lean: lean ? lean(part, u < long / 2 ? 'down' : 'up') : mix(9, bottom.lean),
      };
    },
  };
}
/** Los momentos en que esas sentadillas están hasta abajo. */
const lows = (long = 2.4) => [0, 1, 2].map((i) => 1 + i * (long + 1) + long / 2);

const BOTTOM = { shin: 30, thigh: -9, lean: 42 };

describe('sentadilla', () => {
  test.each<[string, Partial<Scene>, number]>([
    ['mirando a la derecha', {}, 3],
    ['mirando a la izquierda', { facing: -1 }, 3],
    ['con la cámara 25° hacia el frente', { turned: 25 }, 7],
    ['con la cámara 25° hacia atrás', { turned: -25 }, 7],
    ['a la izquierda y con la cámara girada', { facing: -1, turned: 25 }, 7],
    ['con la cámara 45° hacia el frente', { turned: 45 }, 7],
    ['con la cámara 45° hacia atrás', { turned: -45 }, 7],
    ['con la cámara 58° hacia el frente', { turned: 58 }, 8],
    ['con la cámara 58° hacia atrás', { turned: -58 }, 8],
    ['viendo solo la pierna de este lado', { farSure: 0.2 }, 5],
    ['con la cámara en mano', { camera: (t: number) => 9 * Math.sin(t) }, 3],
  ])('mide fondo, espalda y espinilla %s', (_, change, off) => {
    const { body, problem } = measure({ ...squats(BOTTOM), ...change });
    expect(problem).toBeNull();
    expect(body!.facing).toBe(change.facing ?? 1);
    expect(body!.reps).toHaveLength(3);
    for (const rep of body!.reps) {
      // El paralelo queda en −7° del muslo: a −9 va 2 abajo.
      expect(Math.abs(rep.depth! - 2)).toBeLessThan(off);
      expect(Math.abs(rep.lean! - 42)).toBeLessThan(off);
      expect(Math.abs(rep.shin! - 30)).toBeLessThan(off);
      expect(rep.tip!).toBeLessThan(5);
    }
  });

  test.each([1, 1.5])('en repeticiones de %s s no se come el fondo', (long) => {
    const { body } = measure(squats(BOTTOM, { long }));
    expect(body!.reps).toHaveLength(3);
    for (const rep of body!.reps) expect(Math.abs(rep.depth! - 2)).toBeLessThan(3);
  });

  test.each([
    ['0.25 s', 2.4, 0.25],
    ['0.2 s y bajando rápido', 1.5, 0.2],
  ])('con la cadera tapada abajo por %s no inventa el fondo', (_, long, hidden) => {
    const covered = (t: number) => lows(long).some((low) => Math.abs(t - low) < hidden);
    const { body } = measure({
      ...squats(BOTTOM, { long }),
      sure: (joint, t) => (joint === 'hip' && covered(t) ? 0.2 : 0.6),
    });
    for (const rep of body?.reps ?? []) {
      expect(rep.depth).toBeNull();
      expect(rep.lean).toBeNull();
    }
  });

  test('con la cadera tapada hacia un lado del fondo no se queda corto: calla o acierta', () => {
    for (const long of [1.5, 1.8, 2.4]) {
      for (const [before, after] of [[0.05, 0.2], [0.05, 0.3], [0.2, 0.05], [0.3, 0.1], [0.1, 0.25]]) {
        const covered = (t: number) => lows(long).some((low) => t > low - before && t < low + after);
        const { body } = measure({
          ...squats(BOTTOM, { long }),
          sure: (joint, t) => (joint === 'hip' && covered(t) ? 0.2 : 0.6),
        });
        for (const rep of body?.reps ?? []) if (rep.depth !== null) expect(Math.abs(rep.depth - 2)).toBeLessThan(5);
      }
    }
  });

  test('una pausa abajo no le quita la medida', () => {
    const base = squats(BOTTOM);
    for (const pause of [0.4, 1, 1.7]) {
      const [down, rest] = [1.2, 1];
      const whole = 2 * down + pause + rest;
      const at = (t: number) => {
        const u = t < 1 ? 0 : (t - 1) % whole;
        // El mismo movimiento, detenido `pause` segundos hasta abajo.
        const same = u < down ? u : u < down + pause ? down : u - pause;
        return base.at(1 + Math.min(same, 2 * down));
      };
      const { body } = measure({ at, seconds: 1 + 3 * whole });
      expect(body!.reps).toHaveLength(3);
      for (const rep of body!.reps) expect(Math.abs(rep.depth! - 2)).toBeLessThan(4);
    }
  });

  test('una sola postura dudosa abajo no le quita la medida', () => {
    const { body } = measure({
      ...squats(BOTTOM),
      sure: (joint, t) => (joint === 'hip' && lows().some((low) => Math.abs(t - low) < 0.05) ? 0.2 : 0.6),
    });
    for (const rep of body!.reps) expect(Math.abs(rep.depth! - 2)).toBeLessThan(4);
  });

  test('sin ver la rodilla ni el pie no se sabe hacia dónde mira, y no se mide', () => {
    const only = (joint: string) => (['hip', 'ankle', 'shoulder'].includes(joint) ? 0.6 : 0.1);
    const result = measure({ ...squats(BOTTOM), facing: -1, sure: only });
    expect(result).toMatchObject({ body: null, problem: 'hidden' });
  });

  test('con 3 cm de error en cada punto falla 5 grados cuando mucho', () => {
    for (const rep of measure({ ...squats(BOTTOM), noise: 3 }).body!.reps) {
      expect(Math.abs(rep.depth! - 2)).toBeLessThan(5);
      expect(Math.abs(rep.lean! - 42)).toBeLessThan(5);
      expect(Math.abs(rep.shin! - 30)).toBeLessThan(5);
    }
  });

  test('una alta se queda corta de fondo', () => {
    const { body } = measure(squats({ shin: 22, thigh: 15, lean: 35 }));
    for (const rep of body!.reps) expect(Math.abs(rep.depth! + 22)).toBeLessThan(3);
  });

  test('nota cuando la cadera sube primero', () => {
    const lean = (part: number, going: 'down' | 'up') =>
      9 + 33 * part + (going === 'up' ? 16 * Math.sin(Math.PI * part) : 0);
    const steady = measure(squats(BOTTOM)).body!.reps;
    for (const [i, rep] of measure(squats(BOTTOM, { lean })).body!.reps.entries()) {
      expect(rep.tip!).toBeGreaterThan(steady[i].tip! + 4);
    }
  });

  test('el hombro tapado no estorba: la espalda sale de la barra', () => {
    const { body } = measure({ ...squats(BOTTOM), sure: (joint) => (joint === 'shoulder' ? 0.1 : 0.6) });
    for (const rep of body!.reps) expect(Math.abs(rep.lean! - 42)).toBeLessThan(2.5);
  });

  test('lo que no se ve no se inventa', () => {
    const { body } = measure({ ...squats(BOTTOM), sure: (joint) => (joint === 'knee' ? 0.2 : 0.6) });
    for (const rep of body!.reps) {
      expect(rep.depth).toBeNull();
      expect(rep.shin).toBeNull();
    }
    expect(measure({ ...squats(BOTTOM), sure: () => 0.2 })).toMatchObject({ body: null, problem: 'hidden' });
  });

  test('si de pie la espalda sale imposible, no se da', () => {
    // Los pies que ve el modelo son de alguien más, a medio metro.
    const { body } = measure({ ...squats(BOTTOM), feetOff: 50 });
    for (const rep of body!.reps) {
      expect(rep.lean).toBeNull();
      expect(rep.tip).toBeNull();
      expect(rep.depth).not.toBeNull();
    }
  });

  test('las proporciones salen del video', () => {
    const { build } = measure(squats(BOTTOM)).body!;
    expect(build!.source).toBe('video');
    // 42 / 52 = 0.808; corregida y acercada al promedio.
    expect(Math.abs(build!.thigh - 0.83)).toBeLessThan(0.02);
  });
});

describe('peso muerto', () => {
  /** Dos jalones: del piso a estar de pie, y de regreso. */
  const pulls: Pick<Scene, 'at' | 'seconds'> = {
    seconds: 9,
    at: (t) => {
      const u = (t - 1) % 4;
      const part = t < 1 ? 0 : (1 - Math.cos((2 * Math.PI * Math.min(u, 3)) / 3)) / 2;
      const mix = (from: number, to: number) => from + (to - from) * part;
      return { shin: mix(10, 3), thigh: mix(25, 88), lean: mix(62, 3) };
    },
  };

  test.each([1, -1] as const)('mide la espalda al arrancar, y no habla del fondo (mira a %s)', (facing) => {
    const { body } = measure({ ...pulls, lift: 'deadlift', facing });
    expect(body!.facing).toBe(facing);
    expect(body!.reps.length).toBeGreaterThan(0);
    // El modelo se queda corto 2 grados y se le suman.
    expect(Math.abs(body!.reps[0].lean! - 64)).toBeLessThan(3);
    expect(body!.reps[0].depth).toBeNull();
    expect(body!.reps[0].shin).toBeNull();
  });
});

describe('cuando no se puede', () => {
  test('cámara muy de frente', () => {
    expect(measure({ ...squats(BOTTOM), turned: 65 })).toMatchObject({ body: null, problem: 'angle' });
  });

  test('en ángulo y viendo solo una pierna, no adivina', () => {
    for (const turned of [45, -45]) {
      expect(measure({ ...squats(BOTTOM), turned, farSure: 0.2 })).toMatchObject({ body: null, problem: 'angle' });
    }
  });

  test('con la rodilla tapada abajo no califica el fondo ni la espinilla, aunque sepa dibujarla', () => {
    const { body } = measure({
      ...squats(BOTTOM),
      sure: (joint, t) => (joint === 'knee' && lows().some((low) => Math.abs(t - low) < 1) ? 0.2 : 0.6),
    });
    for (const rep of body!.reps) {
      expect(rep.depth).toBeNull();
      expect(rep.shin).toBeNull();
      expect(Math.abs(rep.lean! - 42)).toBeLessThan(4);
    }
    const low = lows()[1];
    const drawn = body!.skeleton.find(({ t }) => Math.abs(t - low) < 0.06)!;
    expect(drawn.knee).not.toBeNull();
  });

  test('llegar caminando antes de la primera no le cambia el fondo', () => {
    const still = measure(squats(BOTTOM)).body!.reps[0].depth!;
    for (const step of [22, -22]) {
      // Un segundo antes de bajar todavía estaba un paso más allá.
      const { body } = measure({ ...squats(BOTTOM), walkedCm: (t) => (t < 0.4 ? step : 0) });
      expect(Math.abs(body!.reps[0].depth! - still)).toBeLessThan(1.5);
    }
  });

  test('en banca no se mide, y no es un problema', () => {
    expect(measure({ ...squats(BOTTOM), lift: 'bench' })).toMatchObject({ body: null, problem: null });
  });

  test('con casi ninguna postura', () => {
    const { analysis } = measure(squats(BOTTOM));
    const input = { path: [{ t: 0, x: 0, y: 0, score: 1 }], analysis, box: { cx: 0, cy: 0, rx: 9, ry: 9 } };
    expect(measureBody({ ...input, poses: [], discCm: 45, athlete: NO_ATHLETE, height: H }).problem).toBe('hidden');
  });
});
