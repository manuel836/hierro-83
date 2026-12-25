/** Cómo viene hoy, contra sus propios videos (lib/technique/today.ts). */
import * as fc from 'fast-check';
import { describe, expect, test } from 'vitest';
import { addDays } from '../lib/stats/calendar';
import type { LoggedRep, LoggedSet } from '../lib/technique/log';
import { howToday } from '../lib/technique/today';

const TODAY = '2026-06-15';
let next = 0;
const rep = (up: number, over: Partial<LoggedRep> = {}): LoggedRep => ({
  cm: 60, up, down: 1, pause: null, drift: 2, depth: null, lean: null, mark: null, ...over,
});
/** Una serie de cinco: la primera, a esa velocidad; las demás, más lentas. */
const set = (ago: number, kg: number | null, up: number, over: Partial<LoggedSet> = {}): LoggedSet => ({
  clientId: `v${next++}`, setClientId: null, lift: 'squat', kg, day: addDays(TODAY, -ago),
  reps: [up, up - 0.02, up - 0.04, up - 0.06, up - 0.08].map((one) => rep(one)), thigh: null, ...over,
});
const today = (kg: number, up: number, over: Partial<LoggedSet> = {}) => set(0, kg, up, over);
const usual = [set(4, 140, 0.5), set(8, 140, 0.51), set(12, 140, 0.49)];

describe('contra lo normal en ella', () => {
  test.each([
    [0.42, 'slower', -0.08],
    [0.43, 'slower', -0.07],
    [0.44, 'usual', -0.06],
    [0.5, 'usual', 0],
    [0.56, 'usual', 0.06],
    [0.57, 'faster', 0.07],
    [0.63, 'faster', 0.13],
    [0.64, 'doubtful', 0.14],
  ])('%f m/s: %s', (up, kind, diff) => {
    expect(howToday(today(140, up), usual)).toEqual({ kind, diff, days: 3 });
  });

  test('un día raro no mueve lo normal', () => {
    expect(howToday(today(140, 0.5), [...usual, set(2, 140, 0.9)])).toMatchObject({ kind: 'usual', days: 4 });
  });

  test('de un mismo día cuenta la mejor, y son dos días los que hacen falta', () => {
    const one = [set(4, 140, 0.5), set(4, 140, 0.4)];
    expect(howToday(today(140, 0.42), one)).toEqual({ kind: 'few', diff: null, days: 1 });
    expect(howToday(today(140, 0.42), [...one, set(9, 140, 0.5)])).toMatchObject({ kind: 'slower', diff: -0.08 });
  });

  test('solo los cinco días más nuevos', () => {
    const before = [40, 35, 30, 25, 20].map((ago) => set(ago, 140, 0.8));
    const now = [5, 4, 3, 2, 1].map((ago) => set(ago, 140, 0.5));
    expect(howToday(today(140, 0.5), [...before, ...now])).toEqual({ kind: 'usual', diff: 0, days: 5 });
  });
});

describe('un video malo no decide', () => {
  test('con dos días tiene que pasar de los dos', () => {
    // Uno lento o uno rápido por error, y hoy igual que el bueno.
    expect(howToday(today(140, 0.5), [set(4, 140, 0.5), set(8, 140, 0.35)])).toEqual({ kind: 'usual', diff: 0, days: 2 });
    expect(howToday(today(140, 0.5), [set(4, 140, 0.5), set(8, 140, 0.7)])).toMatchObject({ kind: 'usual', diff: 0 });
    // Entre los dos tampoco dice nada; pasado el más cercano, sí.
    expect(howToday(today(140, 0.42), [set(4, 140, 0.5), set(8, 140, 0.35)])).toMatchObject({ kind: 'usual', diff: 0 });
    expect(howToday(today(140, 0.4), [set(4, 140, 0.5), set(8, 140, 0.47)])).toMatchObject({ kind: 'slower', diff: -0.07 });
    expect(howToday(today(140, 0.57), [set(4, 140, 0.5), set(8, 140, 0.45)])).toMatchObject({ kind: 'faster', diff: 0.07 });
  });

  test('desde tres días manda el de en medio: más días no lo hacen más sordo', () => {
    const past = (...ups: number[]) => ups.map((up, i) => set(4 * (i + 1), 140, up));
    expect(howToday(today(140, 0.42), past(0.5, 0.35, 0.51))).toMatchObject({ kind: 'slower', diff: -0.08 });
    // 0.46 y 0.54 en medio: lo normal es 0.50.
    expect(howToday(today(140, 0.43), past(0.46, 0.54, 0.3, 0.7))).toMatchObject({ kind: 'slower', diff: -0.07, days: 4 });
  });

  test('una repetición corta o dudosa no cuenta, por rápida que sea', () => {
    for (const mark of ['short', 'doubt'] as const) {
      const now = today(140, 0.5, { reps: [rep(0.5), rep(0.48), rep(0.65, { mark, cm: 42 }), rep(0.44)] });
      expect(howToday(now, usual)).toMatchObject({ kind: 'usual', diff: 0 });
    }
  });

  test('sin las dos primeras bien medidas, la mejor ya trae cansancio: ese video no sirve', () => {
    const late = [0.5, 0.48, 0.42, 0.4].map((up, i) => rep(up, { mark: i < 2 ? 'doubt' : null }));
    expect(howToday(today(140, 0.5, { reps: late }), usual)).toMatchObject({ kind: 'unmeasured' });
    expect(howToday(today(140, 0.5), [4, 8].map((ago) => set(ago, 140, 0.5, { reps: late })))).toMatchObject({ kind: 'few' });
    const second = today(140, 0.5, { reps: [rep(0.5, { mark: 'doubt' }), rep(0.49), rep(0.47)] });
    expect(howToday(second, usual)).toMatchObject({ kind: 'usual', diff: -0.01 });
  });
});

describe('con otro peso', () => {
  test('más pesado se sube más lento: se descuenta', () => {
    // 5 × 147 da unos 165 de máximo; 7 kg son 4.2 %, que valen 0.06 m/s.
    const heavier = [set(4, 147, 0.44), set(8, 147, 0.44)];
    // Sin descontarlo serían 0.08 más rápido.
    expect(howToday(today(140, 0.52), heavier)).toMatchObject({ kind: 'usual', diff: 0.02 });
    expect(howToday(today(140, 0.42), heavier)).toMatchObject({ kind: 'slower', diff: -0.08 });
  });

  test('a más de 10 % no se compara', () => {
    expect(howToday(today(140, 0.5), [set(4, 155, 0.4), set(8, 125, 0.6)])).toEqual({ kind: 'few', diff: null, days: 0 });
  });
});

describe('cuándo calla', () => {
  test('sin kilos, sin velocidad o con videos de hace más de 8 semanas', () => {
    const few = { kind: 'few', diff: null, days: 0 };
    const unmeasured = { ...few, kind: 'unmeasured' };
    expect(howToday(set(0, null, 0.5), usual)).toEqual(unmeasured);
    const failed = today(140, 0.5, { reps: [rep(0.1, { mark: 'failed' })] });
    expect(howToday(failed, usual)).toEqual(unmeasured);
    expect(howToday(today(140, 0.3), [set(57, 140, 0.5), set(60, 140, 0.5)])).toEqual(few);
    expect(howToday(today(140, 0.3), [set(55, 140, 0.5), set(56, 140, 0.5)])).toMatchObject({ kind: 'slower' });
  });

  test('otro levantamiento, el mismo día o un día que aún no llega no cuentan', () => {
    const others = [
      set(4, 140, 0.9, { lift: 'deadlift' }), set(0, 140, 0.9), set(-1, 140, 0.9), set(6, 140, 0.9, { lift: 'bench' }),
    ];
    expect(howToday(today(140, 0.5), others)).toMatchObject({ kind: 'few', days: 0 });
  });

  test('en peso muerto, con otro recorrido es otra variante', () => {
    const pull = (ago: number, cm: number) =>
      set(ago, 160, 0.4, { lift: 'deadlift', reps: [rep(0.4, { cm }), rep(0.38, { cm })] });
    expect(howToday(pull(0, 50), [pull(4, 38), pull(8, 38)])).toEqual({ kind: 'different', diff: null, days: 0 });
    expect(howToday(pull(0, 50), [pull(4, 48), pull(8, 52)])).toMatchObject({ kind: 'usual', days: 2 });
  });

  test('quedarse corto en sentadilla no es venir más fuerte', () => {
    const squat = (ago: number, up: number, over: Partial<LoggedRep>) =>
      set(ago, 140, up, { reps: [rep(up, over), rep(up - 0.02, over)] });
    const deep = [squat(4, 0.5, { depth: 5 }), squat(8, 0.5, { depth: 5 })];
    expect(howToday(squat(0, 0.58, { cm: 45 }), deep)).toMatchObject({ kind: 'different' });
    expect(howToday(squat(0, 0.58, { depth: -4 }), deep)).toMatchObject({ kind: 'different' });
    expect(howToday(squat(0, 0.58, { depth: 1 }), deep)).toMatchObject({ kind: 'faster' });
    // Un poco corto se compara, pero no alcanza para creer que viene más fuerte.
    const bit = (up: number, cm: number) => howToday(squat(0, up, { cm }), deep);
    expect(bit(0.58, 56)).toEqual({ kind: 'different', diff: null, days: 2 });
    expect(bit(0.58, 57)).toMatchObject({ kind: 'faster' });
    expect(bit(0.42, 56)).toMatchObject({ kind: 'slower' });
    // Con un solo día parecido, faltan días: no es que se mueva distinto.
    expect(howToday(squat(0, 0.58, { cm: 45 }), deep.slice(1))).toEqual({ kind: 'few', diff: null, days: 0 });
  });

  test('con pausa y sin pausa no se comparan', () => {
    const press = (ago: number, pause: number) =>
      set(ago, 100, 0.4, { lift: 'bench', reps: [rep(0.4, { cm: 35, pause }), rep(0.38, { cm: 35, pause })] });
    expect(howToday(press(0, 0.1), [press(4, 0.8), press(8, 1)])).toMatchObject({ kind: 'different' });
    expect(howToday(press(0, 0.6), [press(4, 0.35), press(8, 1)])).toMatchObject({ kind: 'usual', days: 2 });
    expect(howToday(press(0, 0.2), [press(4, 0.35), press(8, 0)])).toMatchObject({ kind: 'usual', days: 2 });
  });

  test('si se sabe que su máximo es otro, una serie ligera se reconoce aunque no haya grabado más', () => {
    const light = [set(4, 100, 0.9), set(8, 100, 0.9)];
    expect(howToday(today(100, 0.8), light).kind).toBe('slower');
    expect(howToday(today(100, 0.8), light, 200)).toEqual({ kind: 'light', diff: null, days: 0 });
  });

  test('una serie ligera no dice cómo viene', () => {
    expect(howToday(today(90, 0.9), usual)).toEqual({ kind: 'light', diff: null, days: 0 });
    expect(howToday(today(100, 0.9), usual).kind).not.toBe('light');
  });
});

describe('reglas con casos inventados', () => {
  const speeds = fc.integer({ min: 20, max: 90 }).map((v) => v / 100);
  const past = fc.array(
    fc.record({ ago: fc.integer({ min: 1, max: 70 }), kg: fc.integer({ min: 40, max: 80 }).map((k) => k * 2.5), up: speeds }),
    { maxLength: 12 },
  );
  const order = ['slower', 'usual', 'faster', 'doubtful'];

  test('subir más rápido nunca lo hace ver más lento', async () => {
    await fc.assert(
      fc.property(past, speeds, speeds, (days, a, b) => {
        const log = days.map(({ ago, kg, up }) => set(ago, kg, up));
        const [slow, fast] = [Math.min(a, b), Math.max(a, b)].map((up) => howToday(today(140, up), log));
        expect(slow.days).toBe(fast.days);
        if (slow.diff === null) expect(fast.kind).toBe(slow.kind);
        else expect(order.indexOf(slow.kind)).toBeLessThanOrEqual(order.indexOf(fast.kind));
      }),
    );
  });

  test('el orden de los videos no importa, y nunca opina con menos de dos días', async () => {
    await fc.assert(
      fc.property(past, speeds, (days, up) => {
        const log = days.map((one) => set(one.ago, one.kg, one.up));
        const now = today(140, up);
        const said = howToday(now, log);
        expect(howToday(now, [...log].reverse())).toEqual(said);
        if (said.diff !== null) expect(new Set(log.map(({ day }) => day)).size).toBeGreaterThanOrEqual(2);
      }),
    );
  });
});
