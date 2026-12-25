/** De la posición del disco a repeticiones: series fabricadas con medida conocida. */
import * as fc from 'fast-check';
import { describe, expect, test } from 'vitest';
import { analyze, completed, overview, smooth } from '../lib/technique/reps';
import type { Analysis, Lift, Spot } from '../lib/technique/types';

const CM_PER_PX = 0.5;
const FLOOR_PX = 500;

/** Altura en cm a cada segundo: tramos quietos y tramos suaves de una altura a otra. */
type Segment = [seconds: number, toCm: number];

function height(fromCm: number, segments: Segment[], t: number): number {
  let [start, from] = [0, fromCm];
  for (const [seconds, to] of segments) {
    if (t <= start + seconds) return from + ((to - from) * (1 - Math.cos((Math.PI * (t - start)) / seconds))) / 2;
    [start, from] = [start + seconds, to];
  }
  return from;
}

const total = (segments: Segment[]) => segments.reduce((sum, [seconds]) => sum + seconds, 0);

/** Intervalos de 1/30 s; con `irregular`, entre 0.6 y 1.4 veces eso. */
function path(fromCm: number, segments: Segment[], irregular = false): Spot[] {
  const out: Spot[] = [];
  for (let t = 0, i = 0; t <= total(segments); i++) {
    out.push({ t, x: 100, y: FLOOR_PX - height(fromCm, segments, t) / CM_PER_PX, score: 1 });
    t += (irregular ? 1 + 0.4 * Math.sin(i * 2.3) : 1) / 30;
  }
  return out;
}

/** Sentadillas desde de pie: una por cada recorrido. */
const squats = (ranges: number[], seconds = 2): Segment[] => [
  [1, 100],
  ...ranges.flatMap((cm): Segment[] => [
    [seconds / 2, 100 - cm],
    [seconds / 2, 100],
  ]),
  [1, 100],
];

const squat = (segments: Segment[], irregular = false) =>
  analyze(path(100, segments, irregular), CM_PER_PX, 'squat', null);

describe('analyze', () => {
  test('cinco sentadillas de 60 cm', () => {
    const result = squat(squats([60, 60, 60, 60, 60]));
    expect(result.reps).toHaveLength(5);
    for (const rep of result.reps) {
      expect(Math.abs(rep.rangeCm - 60)).toBeLessThanOrEqual(1);
      expect(rep.start).toBeLessThan(rep.low);
      expect(rep.low).toBeLessThanOrEqual(rep.rise);
      expect(rep.rise).toBeLessThan(rep.end);
      expect(rep.upS).toBeCloseTo(rep.end - rep.rise, 6);
      expect(rep.downS).toBeGreaterThan(0.6);
      expect(rep.speed).toBeGreaterThan(0.5);
      expect(rep.peakSpeed).toBeGreaterThan(rep.speed);
      expect(rep.driftCm).toBeCloseTo(0, 6);
      expect(rep.stickPct).toBeNull();
    }
    expect(result.reps[0].low).toBeCloseTo(2, 1);
    expect(result.fps).toBeCloseTo(30, 6);
    expect(result.lift).toBe('squat');
    expect(result.lostAt).toBeNull();
    expect(result.heightCm).toHaveLength(result.speed.length);
    expect(result.sideCm).toHaveLength(result.speed.length);
    expect(Math.max(...result.speed)).toBeGreaterThan(0.5);
    expect(Math.min(...result.speed)).toBeLessThan(-0.5);
  });

  test('con cuadros a ritmo irregular mide igual', () => {
    const steady = squat(squats([60, 60, 60, 60, 60]));
    const uneven = squat(squats([60, 60, 60, 60, 60]), true);
    expect(uneven.reps).toHaveLength(5);
    uneven.reps.forEach((rep, i) => {
      expect(Math.abs(rep.rangeCm - steady.reps[i].rangeCm)).toBeLessThan(0.5);
      expect(Math.abs(rep.speed - steady.reps[i].speed)).toBeLessThan(0.05);
      expect(Math.abs(rep.end - steady.reps[i].end)).toBeLessThan(0.1);
    });
  });

  test('mide el desvío desde que empieza a bajar', () => {
    const spots = path(100, squats([60])).map((s) => ({ ...s, x: s.t > 1.2 && s.t < 1.8 ? 110 : 100 }));
    const [rep] = analyze(spots, CM_PER_PX, 'squat', null).reps;
    expect(rep.driftCm).toBeGreaterThan(4);
  });

  test('los cuadros perdidos no cuentan ni inventan repeticiones', () => {
    const spots = path(100, squats([60, 60, 60])).map((s, i) =>
      i % 40 > 30 ? { ...s, y: i % 2 ? 0 : 900, lost: true } : s,
    );
    const result = analyze(spots, CM_PER_PX, 'squat', 6.5);
    expect(result.reps).toHaveLength(3);
    for (const rep of result.reps) expect(Math.abs(rep.rangeCm - 60)).toBeLessThan(2);
    expect(result.lostAt).toBe(6.5);
  });

  test('si algo tapó el disco a media repetición, su medida queda como dudosa', () => {
    // La segunda va del segundo 3 al 5.
    const spots = path(100, squats([60, 60, 60])).map((s) =>
      s.t > 3.3 && s.t < 3.8 ? { ...s, y: 0, lost: true } : s,
    );
    const result = analyze(spots, CM_PER_PX, 'squat', null);
    expect(result.reps.map((rep) => rep.doubt)).toEqual([null, 'hidden', null]);
    // Dos cuadros sin verlo no bastan para dudar.
    const blink = path(100, squats([60])).map((s, i) => (i === 45 || i === 46 ? { ...s, lost: true } : s));
    expect(analyze(blink, CM_PER_PX, 'squat', null).reps[0].doubt).toBeNull();
  });

  test('una medida dudosa no se juzga ni sirve de referencia', () => {
    const result = squat(squats([60, 60, 40]));
    result.reps[2].doubt = 'hidden';
    expect(overview(result)).toMatchObject({ short: [], lossPct: null });
    result.reps[2] = { ...result.reps[2], rangeCm: 90 };
    expect(overview(result).bestCm).toBeLessThan(61);
  });

  test('detecta dónde se frena en la subida', () => {
    const segments: Segment[] = [[1, 100], [1, 40], [0.5, 64], [0.5, 66], [0.5, 100], [1, 100]];
    const [rep] = squat(segments).reps;
    expect(rep.stickPct).toBeGreaterThan(30);
    expect(rep.stickPct).toBeLessThan(55);
  });

  test('en banca mide la pausa en el pecho', () => {
    const segments: Segment[] = [[1, 50], [1, 10], [0.8, 10], [1, 50], [1, 50]];
    const [rep] = analyze(path(50, segments), CM_PER_PX, 'bench', null).reps;
    expect(rep.pauseS).toBeGreaterThan(0.5);
    expect(rep.pauseS).toBeLessThan(1.1);
  });

  test('peso muerto: la espera antes del primer jalón no es pausa y la bajada va después', () => {
    const segments: Segment[] = [[3, 0], [1, 50], [0.5, 50], [1, 0], [1, 0], [1, 50], [0.5, 50], [1.5, 0], [1, 0]];
    const { reps } = analyze(path(0, segments), CM_PER_PX, 'deadlift', null);
    expect(reps).toHaveLength(2);
    expect(reps[0].pauseS).toBeNull();
    expect(reps[1].pauseS).toBeGreaterThan(0.5);
    for (const rep of reps) expect(rep.start).toBe(rep.rise);
    expect(reps[0].start).toBeGreaterThan(2.9);
    expect(reps[0].downS).toBeGreaterThan(0.6);
    expect(reps[0].downS).toBeLessThan(1.1);
    expect(reps[1].downS).toBeGreaterThan(1);
    expect(reps[1].downS).toBeLessThan(1.6);
  });

  test('peso muerto: si no se ve la bajada, no la inventa', () => {
    const { reps } = analyze(path(0, [[1, 0], [1, 50], [1, 50]]), CM_PER_PX, 'deadlift', null);
    expect(reps).toHaveLength(1);
    expect(reps[0].downS).toBeNull();
  });

  test.each([
    ['sin cuadros', []],
    ['con un cuadro', path(100, []).slice(0, 1)],
    ['con menos de 8 cuadros', path(100, squats([60])).slice(0, 7)],
    ['quieto', path(100, [[4, 100]])],
    ['todo perdido', path(100, squats([60])).map((s) => ({ ...s, lost: true }))],
    ['con tiempos repetidos', path(100, squats([60])).map((s) => ({ ...s, t: 0 }))],
  ])('%s no hay repeticiones ni NaN', (_, spots) => {
    const result = analyze(spots, CM_PER_PX, 'squat', null);
    expect(result.reps).toEqual([]);
    const numbers = [result.fps, ...result.heightCm, ...result.sideCm, ...result.speed];
    expect(numbers.every(Number.isFinite)).toBe(true);
  });

  test('cuenta exacta con cualquier número, recorrido y ritmo', async () => {
    await fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 12 }),
        fc.double({ min: 20, max: 80, noNaN: true }),
        fc.double({ min: 1.2, max: 4, noNaN: true }),
        (count, cm, seconds) => {
          expect(squat(squats(Array(count).fill(cm), seconds)).reps).toHaveLength(count);
        },
      ),
    );
  });
});

describe('smooth', () => {
  test('quita el temblor sin retrasar', () => {
    const noisy = Array.from({ length: 90 }, (_, i) => i + (i % 2 ? 1 : -1));
    const clean = smooth(noisy, 30);
    expect(clean).toHaveLength(90);
    for (let i = 15; i < 75; i++) expect(Math.abs(clean[i] - i)).toBeLessThan(0.2);
  });

  test('con menos de 8 valores los deja igual', () => {
    expect(smooth([1, 9, 2], 30)).toEqual([1, 9, 2]);
  });
});

describe('overview', () => {
  test('señala la que se quedó corta', () => {
    const summary = overview(squat(squats([60, 60, 45, 60, 60])));
    expect(summary.short).toEqual([2]);
    expect(summary.bestCm).toBeCloseTo(60, 0);
  });

  test('en peso muerto se compara contra la más larga que otra confirme', () => {
    const of = (lift: 'deadlift' | 'squat', ...cm: number[]) => {
      const { bestCm, short, long } = overview({ ...squat(squats(cm)), lift });
      return [Math.round(bestCm), short, long];
    };
    expect(of('deadlift', 68, 55, 60, 60, 59)).toEqual([60, [1], [0]]);
    expect(of('squat', 68, 55, 60, 60, 59)).toEqual([68, [1, 2, 3, 4], []]);
    // Si ninguna se parece a otra, no hay con qué dudar de la más larga.
    expect(of('deadlift', 60, 50, 40)).toEqual([60, [1, 2], []]);
  });

  test('compara la última con la más rápida', () => {
    const slow = squat([[1, 100], [1, 40], [1, 100], [1, 40], [2, 100], [1, 100]]);
    const summary = overview(slow);
    expect(summary.fastest).toBe(slow.reps[0].speed);
    expect(summary.lossPct).toBeGreaterThan(30);
  });

  test('con una sola no hay pérdida, y sin ninguna todo es cero', () => {
    expect(overview(squat(squats([60]))).lossPct).toBeNull();
    expect(overview(squat([[4, 100]]))).toEqual({
      bestCm: 0, fastest: 0, short: [], long: [], lossPct: null,
    });
  });
});

describe('lo que pasa alrededor de la serie', () => {
  const run = (from: number, segments: Segment[], lift: Lift = 'squat', lostAt: number | null = null) =>
    analyze(path(from, segments), CM_PER_PX, lift, lostAt);
  const cm = (a: Analysis) => a.reps.map((rep) => Math.round(rep.rangeCm));

  test.each([2, 3, 4, 5])('guardar la barra sube %i cm de más y no hace cortas a las otras', (extra) => {
    const reps = Array.from({ length: 5 }, (): Segment[] => [[1, 22], [0.9, 60], [0.6, 60]]).flat();
    const result = run(60, [[1, 60], ...reps, [0.6, 60 + extra], [1, 60 + extra - 1], [1, 50]], 'bench');
    expect(cm(result)).toHaveLength(5);
    for (const range of cm(result)) expect(Math.abs(range - 38)).toBeLessThanOrEqual(1);
    expect(overview(result).short).toEqual([]);
    expect(overview(result).lossPct).toBeLessThan(5);
    expect(result.reps[4].stickPct).toBeNull();
  });

  test('frenarse casi arriba y terminar no es quedarse corto', () => {
    const hard: Segment[] = [[1, 22], [1, 56], [0.6, 56.3], [0.8, 60]];
    const result = run(60, [[1, 60], [1, 22], [0.9, 60], [0.7, 60], [1, 22], [0.9, 60], [0.7, 60], ...hard, [1, 60]], 'bench');
    expect(cm(result)).toEqual([38, 38, 38]);
    expect(overview(result).short).toEqual([]);
  });

  test('perder el disco o cortar el video a media subida deja esa medida como dudosa', () => {
    const cut = path(100, squats([60, 60, 60, 60])).filter((s) => s.t < 8.55);
    const lost = analyze(cut, CM_PER_PX, 'squat', 8.5);
    expect(lost.reps.at(-1)!.doubt).toBe('hidden');
    expect(overview(lost).short).toEqual([]);
    expect(analyze(cut, CM_PER_PX, 'squat', null).reps.at(-1)!.doubt).toBe('cut');
  });

  test('un recorte que empieza a media subida no inventa una corta', () => {
    const spots = path(100, squats([60, 60, 60])).filter((s) => s.t > 2.5).map((s) => ({ ...s, t: s.t - 2.5 }));
    const result = analyze(spots, CM_PER_PX, 'squat', null);
    expect(result.reps[0].doubt).toBe('cut');
    expect(result.reps.slice(1).map((rep) => rep.doubt)).toEqual([null, null]);
    expect(overview(result).short).toEqual([]);
  });

  test('un recorte que empieza ya bajando no sabe cuánto duró la bajada', () => {
    const spots = path(100, squats([60, 60])).filter((s) => s.t > 1.4).map((s) => ({ ...s, t: s.t - 1.4 }));
    const [first, second] = analyze(spots, CM_PER_PX, 'squat', null).reps;
    expect(first.downS).toBeNull();
    expect(first.doubt).toBeNull();
    expect(second.downS).toBeGreaterThan(0.6);
  });

  test('sacar la barra y caminar no es parte de la bajada', () => {
    // Saca la barra, camina medio metro con vaivén, espera y baja en 1.5 s.
    const walk: Segment[] = [[0.5, 104], [0.4, 101], [0.4, 102.5], [0.4, 101], [0.4, 102], [2.5, 101]];
    const spots = path(100, [[0.5, 100], ...walk, [1.5, 41], [1.2, 101], [1, 101], [1.5, 41], [1.2, 101], [1, 101]]);
    const steps = spots.map((s) => ({ ...s, x: 100 + Math.min(1, Math.max(0, (s.t - 1) / 1.6)) * 100 }));
    const result = analyze(steps, CM_PER_PX, 'squat', null);
    expect(result.reps).toHaveLength(2);
    expect(result.reps[0].downS).toBeGreaterThan(1);
    expect(result.reps[0].downS).toBeLessThan(1.6);
    expect(result.reps[0].driftCm).toBeLessThan(2);
    expect(result.reps[0].start).toBeGreaterThan(4.5);
  });

  test('mecerse un poco al quedarse de pie no alarga la subida', () => {
    const sway = path(100, squats([60, 60, 60]).flatMap((part): Segment[] => (part[1] === 100 ? [part, [1.5, 100]] : [part])))
      .map((s) => ({ ...s, y: s.y - (0.8 / CM_PER_PX) * Math.sin(s.t * 2.4) }));
    const result = analyze(sway, CM_PER_PX, 'squat', null);
    expect(result.reps).toHaveLength(3);
    for (const rep of result.reps) {
      expect(rep.upS).toBeLessThan(1.15);
      expect(Math.abs(rep.rangeCm - 60)).toBeLessThan(2);
    }
    expect(overview(result).short).toEqual([]);
  });

  test('en peso muerto, esperar arriba no es bajar', () => {
    const reps: Segment[] = [[1, 50], [2, 50.6], [0.4, 50], [1.3, 0], [1, 0], [1, 50], [1, 50], [1.3, 0], [1, 0]];
    const result = run(0, [[1, 0], ...reps], 'deadlift');
    expect(result.reps).toHaveLength(2);
    expect(result.reps[0].downS).toBeLessThan(1.4);
    expect(result.reps[0].downS).toBeGreaterThan(0.8);
  });

  test('un intento que sube a medias y cae es fallido, no corto', () => {
    const fail: Segment[] = [[1, 40], [1.5, 68], [1, 35], [2, 35]];
    const result = run(100, [...squats([60, 60, 60]), ...fail]);
    expect(result.reps.map((rep) => rep.failed)).toEqual([false, false, false, true]);
    expect(completed(result)).toBe(3);
    expect(overview(result)).toMatchObject({ short: [] });
    expect(Math.abs(overview(result).lossPct!)).toBeLessThan(2);
    expect(result.missed).toBe(false);
  });

  test('un intento que casi no sube también se dice', () => {
    const fail: Segment[] = [[1, 40], [1.5, 56], [1, 35], [2, 35]];
    const result = run(100, [...squats([60, 60, 60]), ...fail]);
    expect(completed(result)).toBe(3);
    expect(result.missed).toBe(true);
    // Terminar de grabar abajo, sin esperar, no prueba nada.
    expect(run(100, [...squats([60, 60]), [1, 40], [0.3, 40]]).missed).toBe(false);
  });

  test('dejar la barra en el rack no es un intento fallido, aunque el recorrido sea corto', () => {
    const reps = Array.from({ length: 4 }, (): Segment[] => [[0.8, 42], [0.7, 60], [0.5, 60]]).flat();
    const result = run(60, [[1, 60], ...reps, [0.6, 63], [1, 50], [2, 50]], 'bench');
    expect(result.reps).toHaveLength(4);
    expect(result.missed).toBe(false);
    // En banca, el que se queda en el pecho sí.
    expect(run(60, [[1, 60], ...reps, [0.8, 42], [0.8, 46], [0.6, 41], [2, 41]], 'bench').missed).toBe(true);
  });

  test('subir la barra del piso al hombro antes de empezar no cuenta', () => {
    const lift: Segment[] = [[1, 0], [1.2, 108], [1.5, 100]];
    const result = run(0, [...lift, ...squats([60, 60, 60]).slice(1), [1.5, 0], [1.5, 0]]);
    expect(cm(result)).toEqual([60, 60, 60]);
    expect(overview(result).short).toEqual([]);
    expect(result.missed).toBe(false);
  });

  test('bajar la barra al piso al terminar tampoco es un intento', () => {
    expect(run(100, [...squats([60, 60, 60]), [2, 0], [2, 0]]).missed).toBe(false);
  });

  test.each([3, 5])('una sola en banca, con %i cm de más al sacarla y al guardarla', (extra) => {
    const single: Segment[] = [[1, 60 + extra], [0.5, 60 + extra], [0.6, 60], [1.2, 60], [1.1, 22], [1.1, 60], [1, 60]];
    const result = run(50, [[0.5, 50], ...single, [0.6, 60 + extra], [0.8, 60 + extra], [1, 50]], 'bench');
    expect(result.reps).toHaveLength(1);
    const [rep] = result.reps;
    expect(Math.abs(rep.rangeCm - 38)).toBeLessThan(1);
    expect(rep.upS).toBeLessThan(1.2);
    expect(rep.stickPct).toBeNull();
  });

  test('un solo peso muerto que casi se detiene al 90 % termina hasta arriba', () => {
    const [rep] = run(0, [[1, 0], [1, 49.5], [1, 50.3], [0.6, 55], [1.5, 55]], 'deadlift').reps;
    expect(Math.abs(rep.rangeCm - 55)).toBeLessThan(1);
    expect(rep.upS).toBeGreaterThan(2);
  });

  test('en recorridos cortos, un centímetro de diferencia no es quedarse corto', () => {
    const bench = (...ranges: number[]) =>
      overview(run(60, [[1, 60], ...ranges.flatMap((cm): Segment[] => [[0.9, 60 - cm], [0.8, 60], [0.6, 60]]), [1, 60]], 'bench')).short;
    expect(bench(27, 27, 25.5)).toEqual([]);
    expect(bench(27, 27, 24)).toEqual([2]);
  });

  test('descuenta lo que se movió la cámara', () => {
    const shake = (t: number) => ({ camX: 8 * Math.sin(t * 3), camY: 9 * Math.sin(t * 1.7 + 1) - 9 * Math.sin(1) });
    const spots = path(100, squats([60, 60, 60, 60])).map((s) => {
      const camera = shake(s.t);
      return { ...s, x: s.x + camera.camX, y: s.y + camera.camY, ...camera };
    });
    const result = analyze(spots, CM_PER_PX, 'squat', null);
    for (const rep of result.reps) {
      expect(Math.abs(rep.rangeCm - 60)).toBeLessThan(1);
      expect(rep.driftCm).toBeLessThan(0.5);
    }
    expect(result.cameraCm).toBeGreaterThan(5);
    // Un temblor mínimo del seguidor no cuenta como cámara movida.
    const calm = path(100, squats([60])).map((s, i) => ({ ...s, camX: 0.2 * (i % 2), camY: 0 }));
    expect(analyze(calm, CM_PER_PX, 'squat', null).cameraCm).toBe(0);
  });
});
