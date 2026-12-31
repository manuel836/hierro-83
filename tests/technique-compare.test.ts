/** Comparar un análisis con los de otros días: con cuáles, y qué se puede afirmar. */
import * as fc from 'fast-check';
import { describe, expect, test } from 'vitest';
import { noProgress, progress, similarSets, summary } from '../lib/technique/compare';
import { TECHNIQUE_EVIDENCE } from '../lib/technique/evidence';
import { techniqueLift } from '../lib/technique/lift';
import type { LoggedRep, LoggedSet } from '../lib/technique/log';
import { POOL } from '../lib/planner/pool';

let next = 0;
const rep = (over: Partial<LoggedRep> = {}): LoggedRep => ({
  cm: 60,
  up: 0.45,
  down: 1.4,
  pause: 0,
  drift: 3,
  depth: 2,
  lean: 42,
  mark: null,
  ...over,
});
const set = (day: string, over: Partial<LoggedSet> = {}, reps: Partial<LoggedRep>[] = [{}, {}, {}]): LoggedSet => ({
  clientId: `serie-${++next}`,
  setClientId: null,
  lift: 'squat',
  kg: 140,
  day,
  thigh: null,
  ...over,
  reps: reps.map(rep),
});
const days = (sets: LoggedSet[]) => sets.map((one) => one.day);
const titles = (now: LoggedSet, past: LoggedSet[]) => progress(now, past).map((tip) => tip.title);

describe('lo que resume a una serie', () => {
  test('la velocidad de la mejor y la mediana de lo demás; sin las fallidas ni las dudosas', () => {
    const one = set('2026-12-24', {}, [
      { up: 0.5, depth: 1, lean: 40 },
      { up: 0.44, depth: 5, lean: 44, mark: 'short' },
      { up: 0.9, depth: 30, lean: 80, mark: 'doubt' },
      { up: 0.1, depth: -30, lean: 5, mark: 'failed' },
      { up: 0.48, depth: 3, lean: 41 },
    ]);
    // La dudosa sí se hizo; la fallida, no.
    expect(summary(one)).toEqual({ count: 4, up: 0.5, depth: 3, lean: 41, down: 1.4, pause: 0 });
  });

  test('sin medidas del cuerpo o sin repeticiones que cuenten, null', () => {
    const blind = set('2026-12-24', {}, [{ depth: null, lean: null, down: null }]);
    expect(summary(blind)).toMatchObject({ up: 0.45, depth: null, lean: null, down: null });
    expect(summary(set('2026-12-24', {}, [{ mark: 'doubt' }]))).toMatchObject({ count: 1, up: null });
  });
});

describe('con cuáles se compara', () => {
  const now = set('2026-12-24');

  test('mismo levantamiento, días anteriores y un peso parecido, de la más vieja a la más nueva', () => {
    const log = [
      set('2026-12-17', { kg: 147 }),
      set('2026-12-03', { kg: 133 }),
      set('2026-12-10', { kg: 147.5 }),
      set('2026-12-11', { kg: 132.5 }),
      set('2026-12-12', { lift: 'deadlift' }),
      set('2026-12-13', { kg: null }),
      set('2026-12-24', { kg: 140 }),
      set('2026-12-25', { kg: 140 }),
    ];
    expect(days(similarSets(now, log))).toEqual(['2026-12-03', '2026-12-17']);
  });

  test('con pesos chicos, 2.5 kg de diferencia todavía se comparan', () => {
    const light = set('2026-12-24', { kg: 40 });
    expect(similarSets(light, [set('2026-12-17', { kg: 42.5 })])).toHaveLength(1);
    expect(similarSets(light, [set('2026-12-17', { kg: 43 })])).toHaveLength(0);
  });

  test('una por día: la de peso más parecido y, si empatan, la más rápida', () => {
    const log = [
      set('2026-12-17', { kg: 137.5 }),
      set('2026-12-17', {}, [{ up: 0.4 }]),
      set('2026-12-17', { clientId: 'esta' }, [{ up: 0.47 }]),
    ];
    expect(similarSets(now, log).map((one) => one.clientId)).toEqual(['esta']);
  });

  test('solo las tres más nuevas, sin importar en qué orden lleguen', () => {
    const log = ['2026-11-26', '2026-12-17', '2026-12-03', '2026-12-10'].map((day) => set(day));
    expect(days(similarSets(now, log))).toEqual(['2026-12-03', '2026-12-10', '2026-12-17']);
  });

  test('sin kilos no hay con qué comparar', () => {
    expect(similarSets(set('2026-12-24', { kg: null }), [set('2026-12-17')])).toEqual([]);
  });

  test('un peso muerto sumo no se compara con uno convencional: el recorrido es otro', () => {
    const pull = (day: string, cm: number) => set(day, { lift: 'deadlift' }, [{ cm }]);
    expect(similarSets(pull('2026-12-24', 55), [pull('2026-12-17', 42)])).toEqual([]);
    expect(similarSets(pull('2026-12-24', 55), [pull('2026-12-17', 52)])).toHaveLength(1);
    // En sentadilla, bajar más es justo lo que se quiere ver.
    expect(similarSets(set('2027-01-24', {}, [{ cm: 68 }]), [set('2027-01-17', {}, [{ cm: 52 }])])).toHaveLength(1);
  });

  test('una sentadilla de antes del arreglo del anillo, que pudo salir inflada, solo cuenta si mide parecido', () => {
    const now = set('2027-01-05', {}, [{ cm: 60 }]);
    expect(similarSets(now, [set('2026-12-20', {}, [{ cm: 78 }])])).toEqual([]);
    expect(similarSets(now, [set('2026-12-20', {}, [{ cm: 63 }])])).toHaveLength(1);
  });
});

describe('qué cambió', () => {
  const now = set('2026-12-24', {}, [{ up: 0.5 }]);

  test('más rápido con el mismo peso: vas más fuerte', () => {
    const [tip] = progress(now, [set('2026-12-03', {}, [{ up: 0.43 }])]);
    expect(tip.title).toBe('Vas más fuerte');
    expect(tip.text).toBe('Subes 0.07 m/s más rápido que el 3 dic con el mismo peso.');
    expect(tip.evidence).toEqual(['gonzalez-badillo-2010', 'martinez-cava-2020']);
  });

  test('dice cuántos kilos más, y con menos peso no presume', () => {
    const [tip] = progress(set('2026-12-24', { kg: 142.5 }, [{ up: 0.5 }]), [set('2026-12-03', {}, [{ up: 0.4 }])]);
    expect(tip.text).toContain('con 2.5 kg más');
    expect(titles(set('2026-12-24', { kg: 137.5 }, [{ up: 0.6 }]), [set('2026-12-03', {}, [{ up: 0.4 }])])).toEqual([]);
  });

  test('más lento con el mismo peso o menos avisa sin alarmar; con más peso es lo esperado', () => {
    const before = [set('2026-12-03', {}, [{ up: 0.58 }])];
    const [tip] = progress(now, before);
    expect(tip.title).toBe('Subes más lento');
    expect(tip.text).toContain('0.08 m/s más lento que el 3 dic con el mismo peso');
    expect(tip.text).toContain('cansancio');
    expect(titles(set('2026-12-24', { kg: 145 }, [{ up: 0.5 }]), before)).toEqual([]);
  });

  test('menos que el error de medir no se dice', () => {
    expect(progress(now, [set('2026-12-03', {}, [{ up: 0.44 }])])).toEqual([]);
    expect(progress(now, [set('2026-12-03', {}, [{ up: 0.56 }])])).toEqual([]);
    expect(progress(set('2026-12-24', {}, [{ depth: 9.4 }]), [set('2026-12-03', {}, [{ depth: 2 }])])).toEqual([]);
  });

  test('se resta lo que se lee: 0.50 contra 0.44 no son 0.07', () => {
    const mine = set('2026-12-24', {}, [{ up: 0.504 }]);
    expect(progress(mine, [set('2026-12-03', {}, [{ up: 0.439 }])])).toEqual([]);
  });

  test('si viene mejorando, no se le echa en cara una serie vieja', () => {
    const past = [set('2026-12-10', {}, [{ up: 0.6, depth: 15 }]), set('2026-12-17', {}, [{ up: 0.45, depth: 1 }])];
    expect(progress(now, past)).toEqual([]);
  });

  test('una baja de a poco sí se dice, contra la más nueva que ya la muestre', () => {
    const slow = (day: string, up: number, depth: number) => set(day, {}, [{ up, depth }]);
    const past = [slow('2026-12-03', 0.6, 14), slow('2026-12-10', 0.56, 10), slow('2026-12-17', 0.52, 6)];
    const tips = progress(slow('2026-12-24', 0.48, 1), past);
    expect(tips.map(({ title }) => title)).toEqual(['Subes más lento', 'Bajas menos que antes']);
    expect(tips[0].text).toContain('0.08 m/s más lento que el 10 dic');
    expect(tips[1].text).toContain('9° más arriba que el 10 dic');
  });

  test('sin nada que afirmar, dice por qué', () => {
    const before = (kg: number, up: number) => [set('2026-12-17', { kg }, [{ up }])];
    expect(noProgress(now, before(140, 0.47))).toMatch(/^Vas parejo con la última vez/);
    expect(noProgress(set('2026-12-24', { kg: 145 }, [{ up: 0.3 }]), before(140, 0.5))).toMatch(/con más peso es lo normal/);
    expect(noProgress(set('2026-12-24', { kg: 135 }, [{ up: 0.6 }]), before(140, 0.5))).toMatch(/con menos peso es lo normal/);
    const blurry = set('2026-12-24', {}, [{ mark: 'doubt' }]);
    expect(noProgress(blurry, before(140, 0.5))).toMatch(/no se pudo medir/);
  });

  test('se compara con la más nueva que ya muestre el cambio', () => {
    const past = [
      set('2026-11-26', {}, [{ up: 0.35 }]),
      set('2026-12-03', {}, [{ up: 0.42 }]),
      set('2026-12-17', {}, [{ up: 0.47 }]),
    ];
    expect(progress(now, past)[0].text).toContain('0.08 m/s más rápido que el 3 dic');
  });

  test('el fondo, solo en sentadilla y con 8° o más', () => {
    const deep = set('2026-12-24', {}, [{ depth: 7 }]);
    const [more] = progress(deep, [set('2026-12-03', {}, [{ depth: -3 }])]);
    expect(more.title).toBe('Bajas más que antes');
    expect(more.text).toBe('Tu muslo queda 10° más abajo que el 3 dic.');
    expect(more.evidence).toEqual([]);
    const [less] = progress(set('2026-12-24', {}, [{ depth: -9 }]), [set('2026-12-03', {}, [{ depth: 1 }])]);
    expect(less.title).toBe('Bajas menos que antes');
    expect(less.text).toContain('10° más arriba que el 3 dic');
    const bench = (depth: number, day: string) => set(day, { lift: 'bench' }, [{ depth }]);
    expect(progress(bench(20, '2026-12-24'), [bench(0, '2026-12-03')])).toEqual([]);
  });

  test('de otro año, la fecha lo dice', () => {
    const [tip] = progress(set('2027-01-07', {}, [{ up: 0.6 }]), [set('2026-12-03', {}, [{ up: 0.45 }])]);
    expect(tip.text).toContain('el 3 dic 2026');
  });

  test('con cualquier medida, textos limpios y como mucho dos', async () => {
    const maybe = (min: number, max: number) => fc.option(fc.double({ min, max, noNaN: true }), { nil: null });
    const reps = fc.array(
      fc.record({
        up: fc.double({ min: 0, max: 2, noNaN: true }),
        depth: maybe(-60, 60),
        lean: maybe(0, 90),
        mark: fc.constantFrom<LoggedRep['mark']>(null, 'short', 'failed', 'doubt'),
      }),
      { minLength: 1, maxLength: 6 },
    );
    const past = fc.array(fc.tuple(fc.integer({ min: 1, max: 28 }), maybe(20, 300), reps), { maxLength: 6 });
    await fc.assert(
      fc.property(maybe(20, 300), reps, past, (kg, own, log) => {
        const one = set('2026-12-24', { kg }, own);
        const found = similarSets(one, log.map(([d, weight, r]) => set(`2026-11-${String(d).padStart(2, '0')}`, { kg: weight }, r)));
        const tips = progress(one, found);
        expect(tips.length).toBeLessThanOrEqual(2);
        for (const tip of tips) {
          expect(`${tip.title} ${tip.text}`).not.toMatch(/NaN|undefined|null|Infinity| {2}|-\d/);
          for (const id of tip.evidence) expect(TECHNIQUE_EVIDENCE[id].id).toBe(id);
        }
      }),
      { numRuns: 300 },
    );
  });
});

describe('qué ejercicios se analizan', () => {
  test('de la biblioteca, solo los de competencia', () => {
    const found = POOL.flatMap(({ name }) => (techniqueLift(name) ? [name] : []));
    expect(found.sort()).toEqual([
      'Peso muerto convencional',
      'Peso muerto sumo',
      'Press de banca',
      'Sentadilla trasera con barra',
    ]);
  });

  test.each([
    ['Sentadilla trasera con barra', { lift: 'squat', style: null }],
    ['SENTADILLA LOW BAR', { lift: 'squat', style: null }],
    ['Press banca', { lift: 'bench', style: null }],
    ['Bench press', { lift: 'bench', style: null }],
    ['Peso muerto', { lift: 'deadlift', style: null }],
    ['Peso muerto convencional', { lift: 'deadlift', style: 'conventional' }],
    ['Peso muerto sumo', { lift: 'deadlift', style: 'sumo' }],
    ['Sentadilla búlgara', null],
    ['Sentadilla frontal', null],
    ['Press de banca con mancuernas', null],
    ['Press inclinado con barra', null],
    ['Peso muerto rumano', null],
    ['Curl de bíceps', null],
    ['', null],
  ])('%s', (name, expected) => {
    expect(techniqueLift(name)).toEqual(expected);
  });
});
