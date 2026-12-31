/** Las observaciones que se leen bajo el video. */
import { describe, expect, test } from 'vitest';
import { notes } from '../lib/technique/notes';
import type { Analysis, Lift, Rep } from '../lib/technique/types';

const rep = (over: Partial<Rep> = {}): Rep => ({
  start: 0, low: 1, rise: 1, end: 2, rangeCm: 50, speed: 0.5, peakSpeed: 0.8,
  upS: 1, downS: 1, pauseS: null, stickPct: null, driftCm: 2, doubt: null, failed: false, ...over,
});

const set = (reps: Partial<Rep>[], lift: Lift = 'squat'): Analysis => ({
  lift, fps: 30, heightCm: [], sideCm: [], speed: [], reps: reps.map(rep), lostAt: null,
  missed: false, cameraCm: 0,
});

const texts = (a: Analysis) => notes(a).map((n) => n.text);
const ranges = (...cm: number[]) => set(cm.map((rangeCm) => ({ rangeCm })));
const speeds = (...all: number[]) => set(all.map((speed) => ({ speed })));

describe('recorrido', () => {
  test('todas completas', () => {
    expect(notes(ranges(50, 49, 48, 50))[0]).toEqual({ tone: 'good', text: 'Recorrido parejo en las 4.' });
  });

  test.each([
    [[50, 50, 44], 'La 3 se quedó corta: 88 % de tu mejor repetición.'],
    [[50, 50, 47.4], 'La 3 se quedó corta: 94 % de tu mejor repetición.'],
    [[50, 50, 40, 40], 'La 3 y la 4 se quedaron cortas.'],
    [[50, 50, 50, 50, 50, 40, 40, 40], '3 de 8 se quedaron cortas: la 6, la 7 y la 8.'],
  ])('%j', (cm, text) => {
    expect(notes(ranges(...cm))[0]).toEqual({ tone: 'warn', text });
  });

  test('en peso muerto, una sola disparada no hace cortas a las demás', () => {
    const pulls = (...cm: number[]) => set(cm.map((rangeCm) => ({ rangeCm })), 'deadlift');
    const long = 'La 1 salió más larga que las demás: su medida puede fallar.';
    expect(texts(pulls(56, 49, 48, 49)).slice(0, 2)).toEqual([long, 'Recorrido parejo en las demás.']);
    expect(texts(pulls(56, 43, 49, 48, 49)).slice(0, 2)).toEqual([long, 'La 2 se quedó corta: 87 % de las demás.']);
    // La punta que se ve sube y baja si la barra se ladea: menos de 10 % no se juzga.
    expect(texts(pulls(50, 49, 48, 46, 46))[0]).toBe('Recorrido parejo en las 5.');
    // Si se van acortando de verdad, se sigue diciendo.
    expect(texts(pulls(50, 49, 44, 43, 43))[0]).toBe('3 de 5 se quedaron cortas: la 3, la 4 y la 5.');
    // En sentadilla sí se puede bajar menos en todas las demás.
    expect(texts(ranges(60, 54, 54, 54))[0]).toBe('3 de 4 se quedaron cortas: la 2, la 3 y la 4.');
  });
});

describe('algo tapó el disco', () => {
  test('lo dice primero y juzga solo a las demás', () => {
    const a = set([{}, { rangeCm: 30, doubt: 'hidden' }, {}]);
    expect(notes(a)[0]).toEqual({ tone: 'warn', text: 'En la 2 algo tapó el disco: su medida puede fallar.' });
    expect(texts(a)).toContain('Recorrido parejo en las demás.');
  });

  test('varias, y la última: no se comenta su velocidad ni dónde se frenó', () => {
    const doubt = { doubt: 'hidden' as const, speed: 0.1, stickPct: 40 };
    expect(texts(set([{}, doubt, doubt]))).toEqual([
      'En la 2 y la 3 algo tapó el disco: sus medidas pueden fallar.',
    ]);
  });
});

describe('lo que no es una repetición completa', () => {
  test('una fallida se dice y no cuenta para el recorrido ni la velocidad', () => {
    const a = set([{ speed: 0.5 }, { speed: 0.45 }, { speed: 0.4 }, { rangeCm: 25, speed: 0.1, failed: true }]);
    expect(texts(a)).toEqual([
      'La 4 no llegó arriba.',
      'Recorrido parejo en las demás.',
      'La última completa subió 20 % más lenta que la mejor: ya había cansancio.',
    ]);
  });

  test('un intento que ni siquiera subió', () => {
    expect(texts({ ...set([{}, {}]), missed: true })[0]).toBe('Después hubo un intento más que no subió.');
  });

  test('cortada por el recorte', () => {
    expect(texts(set([{}, {}, { doubt: 'cut' }]))[0]).toBe('El recorte deja a medias la 3: su medida puede fallar.');
  });

  test('cámara en mano: solo se menciona si se movió bastante', () => {
    const last = (cameraCm: number) => texts({ ...set([{}, {}]), cameraCm }).at(-1);
    expect(last(4)).toMatch(/^La cámara se movió y ya está descontado/);
    expect(last(2)).toBe('Velocidad pareja de principio a fin.');
  });
});

describe('velocidad', () => {
  test.each([
    [0.46, 'good', 'Velocidad pareja de principio a fin.'],
    [0.45, 'info', 'La última subió 10 % más lenta que la mejor.'],
    [0.43, 'info', 'La última subió 14 % más lenta que la mejor.'],
    [0.4, 'warn', 'La última subió 20 % más lenta que la mejor: ya había cansancio.'],
    [0.365, 'warn', 'La última subió 27 % más lenta que la mejor: ya había cansancio.'],
  ])('última a %s m/s', (last, tone, text) => {
    expect(notes(speeds(0.5, last))[1]).toEqual({ tone, text });
  });
});

describe('atasco y pausa', () => {
  test('solo el atasco de la última', () => {
    expect(texts(set([{ stickPct: 30 }, {}]))).toHaveLength(2);
    expect(notes(set([{}, { stickPct: 40 }]))[2]).toEqual({
      tone: 'info',
      text: 'En la última te frenaste al 40 % de la subida.',
    });
  });

  test('la pausa solo se dice en banca y si se midió', () => {
    const reps = [{ pauseS: 0.9 }, { pauseS: 0.4 }];
    expect(notes(set(reps, 'bench')).at(-1)).toEqual({ tone: 'info', text: 'Pausa en el pecho: de 0.4 a 0.9 s.' });
    expect(texts(set(reps, 'squat')).join()).not.toContain('Pausa');
    expect(texts(set([{ pauseS: 0 }, {}], 'bench')).join()).not.toContain('Pausa');
  });

  test('con una sola repetición no hay con qué comparar', () => {
    expect(texts(set([{ stickPct: 40, pauseS: 0.5 }], 'bench'))).toEqual([
      'En la última te frenaste al 40 % de la subida.',
      'Pausa en el pecho: 0.5 s.',
    ]);
    expect(notes(set([]))).toEqual([]);
  });
});
