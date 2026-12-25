/** El peso del día en el entreno: qué video cuenta, a cuánto cambia y que no se cambie dos veces. */
import * as fc from 'fast-check';
import { beforeEach, describe, expect, test, vi } from 'vitest';
import type { PlannedSet } from '../lib/programs/types';
import { prefillSet, type PrefillInput } from '../lib/sessions/planned';
import type { SessionDetail, SetRow } from '../lib/sessions/store';
import { keepChoices, offerText, readChoices, readingText, readToday, tuneLoad, type Reading } from '../lib/sessions/today-load';
import { addDays } from '../lib/stats/calendar';
import { TECHNIQUE_EVIDENCE } from '../lib/technique/evidence';
import type { LoggedSet } from '../lib/technique/log';

const TODAY = '2026-06-15';
const SQUAT = 'sentadilla';
const done = (n: number, kg: number, over: Partial<SetRow> = {}): SetRow => ({
  client_id: `s${n}`, session_id: 'x', user_id: '', exercise_id: SQUAT, set_index: n, side: 'both', weight_kg: kg,
  reps: 5, rir: 2, is_warmup: false, set_type: 'normal', notes: '', created_at: `${TODAY}T18:0${n}:00.000Z`, ...over,
});
const film = (id: string, ago: number, kg: number, up: number, setClientId: string | null = null): LoggedSet => ({
  clientId: id, setClientId, lift: 'squat', kg, day: addDays(TODAY, -ago), thigh: null,
  reps: [{ cm: 60, up, down: 1, pause: null, drift: 2, depth: null, lean: null, mark: null }],
});
const before = [film('a', 4, 140, 0.5), film('b', 8, 140, 0.5)];
const session = (sets: SetRow[], planned: Partial<PlannedSet>[] = []) =>
  ({ sets, exercises: [{ exercise_id: SQUAT, position: 0, planned_sets: planned }] }) as Pick<SessionDetail, 'sets' | 'exercises'>;

describe('qué video dice cómo viene', () => {
  test('la primera serie, más lenta: propone 5 % menos', () => {
    const log = [film('hoy', 0, 140, 0.4, 's1'), ...before];
    expect(readToday(session([done(0, 60, { is_warmup: true }), done(1, 140)]), SQUAT, log)).toEqual({
      kind: 'slower', diff: -0.1, days: 2, analysisId: 'hoy', number: 1, change: -0.05,
    });
  });

  test('más rápida: la mitad hacia arriba; igual o demasiado, nada', () => {
    const change = (up: number) => readToday(session([done(1, 140)]), SQUAT, [film('hoy', 0, 140, up, 's1'), ...before])?.change;
    expect([change(0.58), change(0.5), change(0.7)]).toEqual([0.025, 0, 0]);
  });

  test('entre las dos primeras, la más pesada y luego la última; la tercera ya es cansancio', () => {
    const sets = [done(1, 140), done(2, 140), done(3, 140)];
    const [one, two, three] = [1, 2, 3].map((n) => film(`v${n}`, 0, 140, 0.4, `s${n}`));
    expect(readToday(session(sets), SQUAT, [one, two, three, ...before])).toMatchObject({ analysisId: 'v2', number: 2 });
    expect(readToday(session(sets), SQUAT, [{ ...one, kg: 145 }, two, ...before])).toMatchObject({ analysisId: 'v1' });
    expect(readToday(session(sets), SQUAT, [three, ...before])).toMatchObject({ kind: 'tired', number: 3, change: 0 });
  });

  test('sin video de hoy, con un dropset, otro ejercicio o en descarga no dice nada', () => {
    const log = [film('hoy', 0, 140, 0.4, 's1'), ...before];
    expect(readToday(session([done(1, 140)]), SQUAT, before)).toBeNull();
    expect(readToday(session([done(1, 140, { set_type: 'drop' })]), SQUAT, log)).toBeNull();
    expect(readToday(session([done(1, 140)]), 'banca', log)).toBeNull();
    expect(readToday(session([done(1, 140)], [{ reps: 5, weightKg: null, deload: true }]), SQUAT, log)).toBeNull();
  });
});

test('el peso cambia en discos que existen, al menos un escalón y nunca más de 10 %', () => {
  expect([140, 142.5, 100, 60, 50].map((kg) => tuneLoad(kg, -0.05))).toEqual([132.5, 135, 95, 57.5, 47.5]);
  expect([140, 100, 60].map((kg) => tuneLoad(kg, 0.025))).toEqual([142.5, 102.5, 62.5]);
  expect(tuneLoad(20, -0.05)).toBe(20);
  expect(tuneLoad(141.2, 0)).toBe(141.2);
  fc.assert(
    fc.property(fc.integer({ min: 10, max: 160 }).map((n) => n * 2.5), fc.constantFrom(-0.05, 0.025), (kg, change) => {
      const next = tuneLoad(kg, change);
      expect(next % 2.5).toBe(0);
      expect(Math.abs(next - kg)).toBeLessThanOrEqual(kg * 0.1);
      expect(Math.sign(next - kg)).toBe(Math.sign(change));
    }),
  );
});

describe('lo que se ofrece', () => {
  const plan = (...kg: (number | null)[]) => kg.map((weightKg) => ({ reps: 5, weightKg }));
  const offer = (sets: SetRow[], planned: Partial<PlannedSet>[], change = -0.05, target?: number) => {
    const workout = session(sets, planned);
    workout.exercises[0].target_sets = target;
    return offerText(workout, SQUAT, { change });
  };

  test('dice el peso si lo que falta lleva uno solo; si no, cuánto', () => {
    expect(offer([done(1, 140)], [], -0.05, 4)).toBe('Bajar a 132.5 kg');
    expect(offer([done(1, 140)], [], 0.025)).toBe('Subir a 142.5 kg');
    expect(offer([done(1, 130)], plan(130, 140, 140))).toBe('Bajar a 132.5 kg');
    expect(offer([done(1, 130)], plan(130, 140, 150))).toBe('Bajar 5 %');
    expect(offer([done(1, 130)], plan(130, 140, 150), 0.025)).toBe('Subir 2.5 %');
    // El dropset no marca el peso de la que sigue.
    expect(offer([done(1, 140), done(2, 100, { set_type: 'drop' })], [], -0.05, 4)).toBe('Bajar a 132.5 kg');
  });

  test('nada si ya no faltan series, si no hay cambio o si un escalón es demasiado', () => {
    expect(offer([done(1, 140), done(2, 140)], plan(140, 140))).toBeNull();
    expect(offer([done(1, 140), done(2, 140)], [], -0.05, 2)).toBeNull();
    expect(offer([done(1, 140)], [], 0, 4)).toBeNull();
    expect(offer([done(1, 20)], [], -0.05, 4)).toBeNull();
  });

  test('un solo cambio al día; haberlo dejado igual no impide otro', () => {
    const said = (change: number) =>
      offerText(session([done(1, 140)]), SQUAT, { change: -0.05 }, { analysisId: 'otro', change, at: '' });
    expect([said(-0.05), said(0.025), said(0)]).toEqual([null, null, 'Bajar a 132.5 kg']);
  });

  test('cada respuesta se entiende y cita estudios que existen', () => {
    const kinds: Reading['kind'][] = ['slower', 'faster', 'usual', 'doubtful', 'unmeasured', 'few', 'light', 'tired'];
    const texts = kinds.map((kind) => readingText({ kind, diff: -0.1, days: 1, number: 3, analysisId: '', change: 0 }));
    expect(new Set(texts.map(({ title }) => title)).size).toBe(kinds.length);
    expect(texts[0].text).toContain('0.10 m/s más lento');
    expect(texts[7].title).toBe('Esta ya fue tu serie 3');
    for (const { evidence } of texts) for (const id of evidence) expect(TECHNIQUE_EVIDENCE[id].id).toBe(id);
  });
});

describe('lo que se sugiere después de aceptar', () => {
  const at = `${TODAY}T18:05:00.000Z`;
  const input = (today: SetRow[], over: Partial<PrefillInput> = {}): PrefillInput => ({
    target: { repMin: 4, repMax: 6, rir: 2 }, today, previous: [], lastSet: null, equipment: ['barra'],
    name: 'Sentadilla', bodyweight: false, adjust: { change: -0.05, at }, ...over,
  });

  test('la que sigue baja una sola vez', () => {
    const first = done(1, 140);
    expect(prefillSet(input([first]))).toMatchObject({ weightKg: 132.5, reps: 5, reason: '5 % menos: hoy vienes más lento.', adjusted: true });
    // Ya hecha con el cambio, la siguiente es igual.
    const second = done(2, 132.5, { created_at: `${TODAY}T18:09:00.000Z` });
    expect(prefillSet(input([first, second]))).toMatchObject({ weightKg: 132.5, reason: 'Como tu serie anterior de hoy.' });
  });

  test('un programa con pesos distintos baja cada uno desde su plan', () => {
    const planned = [130, 140, 150].map((weightKg) => ({ reps: 5, weightKg }));
    const after = (n: number, change: number) =>
      prefillSet(input(Array.from({ length: n }, (_, i) => done(i, 130)), { planned, adjust: { change, at } }));
    expect(after(1, -0.05)).toMatchObject({ weightKg: 132.5, reps: 5 });
    expect(after(2, -0.05)).toMatchObject({ weightKg: 142.5 });
    expect(after(1, 0.025)).toMatchObject({ weightKg: 142.5, reason: '2.5 % más: hoy vienes más fuerte.' });
  });

  test('un mal día no lo regresa: la próxima vez parte del peso que sí hizo', () => {
    const previous = [140, 132.5, 132.5].map((weightKg) => ({ weightKg, reps: 5, rir: 2, side: 'both', setType: 'normal' as const }));
    const next = prefillSet(input([], { previous, adjust: null }));
    expect(next).toMatchObject({ weightKg: 140, reps: 6 });
  });

  test('sin aceptar, o si prefirió dejarlo igual, todo sigue como antes', () => {
    for (const adjust of [null, undefined, { change: 0, at }]) {
      expect(prefillSet(input([done(1, 140)], { adjust }))).toMatchObject({ weightKg: 140, reason: 'Como tu serie anterior de hoy.' });
      const planned = [{ reps: 5, weightKg: 130 }, { reps: 5, weightKg: 140 }];
      expect(prefillSet(input([done(1, 130)], { adjust, planned }))).toMatchObject({ weightKg: 140, reason: 'Es lo que marca tu programa.' });
    }
  });
});

describe('lo elegido', () => {
  let box: Map<string, string>;
  beforeEach(() => {
    box = new Map();
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => box.get(key) ?? null,
      setItem: (key: string, value: string) => void box.set(key, value),
    });
    return () => vi.unstubAllGlobals();
  });

  test('dura lo que el entreno, y otro empieza de cero', () => {
    const choices = { [SQUAT]: { analysisId: 'hoy', change: -0.05, at: 'x' } };
    keepChoices('uno', choices);
    expect(readChoices('uno')).toEqual(choices);
    expect(readChoices('dos')).toEqual({});
    box.set('h83-hoy', 'roto');
    expect(readChoices('uno')).toEqual({});
  });
});
