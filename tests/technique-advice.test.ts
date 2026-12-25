/** Las sugerencias: cada regla la dispara algo medido y se queda callada en su límite. */
import * as fc from 'fast-check';
import { describe, expect, test } from 'vitest';
import { advice, bodyNote } from '../lib/technique/advice';
import { NO_ATHLETE } from '../lib/technique/athlete';
import { TECHNIQUE_EVIDENCE } from '../lib/technique/evidence';
import { pullLean, squatLean } from '../lib/technique/proportions';
import type { Analysis, Athlete, Body, BodyRep, Build, Lift, Rep } from '../lib/technique/types';

const BUILD: Build = { thigh: 0.766, shank: 0.779, seen: null, source: 'video' };
const SQUAT_LEAN = squatLean(BUILD, { shin: 30, kg: 100, heightCm: null });
const PULL_LEAN = pullLean(BUILD, null);

const rep = (over: Partial<Rep> = {}): Rep => ({
  start: 0,
  low: 1,
  rise: 1.5,
  end: 2.5,
  rangeCm: 50,
  speed: 0.5,
  peakSpeed: 0.7,
  upS: 1,
  downS: 1.5,
  pauseS: 0.5,
  stickPct: null,
  driftCm: 2,
  doubt: null,
  failed: false,
  ...over,
});

const set = (lift: Lift, reps: Partial<Rep>[]): Analysis => ({
  lift,
  fps: 30,
  heightCm: [],
  sideCm: [],
  speed: [],
  reps: reps.map(rep),
  lostAt: null,
  missed: false,
  cameraCm: 0,
});

const EMPTY: BodyRep = { depth: null, lean: null, shin: null, tip: null, forwardCm: null };
const body = (reps: Partial<BodyRep>[], build: Build | null = BUILD): Body => ({
  facing: 1,
  build,
  reps: reps.map((r) => ({ ...EMPTY, ...r })),
  skeleton: [],
});

/** Quien ya dijo cómo jala. */
const PULLER: Athlete = { ...NO_ATHLETE, style: 'conventional' };
/** En sentadilla, si no se dice otra cosa, llegó abajo: solo así se compara la espalda. */
const reached = (lift: Lift, r: Partial<BodyRep>) => (lift === 'squat' ? { depth: 6, ...r } : r);

/** Una serie de repeticiones normales con esas medidas del cuerpo. */
function run(lift: Lift, measures: Partial<BodyRep>[], athlete: Partial<Athlete> = {}, kg: number | null = 100) {
  const reps = measures.map((r) => reached(lift, r));
  return advice(set(lift, measures.map(() => ({}))), body(reps), { ...PULLER, ...athlete }, kg);
}
const titles = (tips: { title: string }[]) => tips.map((t) => t.title);
const times = <T>(n: number, value: T): T[] => Array.from({ length: n }, () => value);

describe('profundidad', () => {
  test('en la mitad o más dice en cuántas faltó', () => {
    const [tip] = run('squat', [{ depth: -5 }, { depth: -8 }, { depth: 4 }, { depth: -6 }, { depth: 2 }]);
    expect(tip.title).toBe('Baja un poco más');
    expect(tip.text).toContain('En 3 de 5 te faltó');
    expect(tip.evidence).toEqual(['pallares-2021']);
    expect(tip.text).not.toContain('competencia');
    expect(tip.text).not.toMatch(/nul|mala/i);
  });

  test('a quien compite le recuerda la regla', () => {
    const [tip] = run('squat', [{ depth: -9 }], { competes: true });
    expect(tip.text).toContain('En competencia la cadera debe quedar abajo de la rodilla');
    expect(tip.text).not.toContain('de 1');
  });

  test('justo arriba del límite o en menos de la mitad no dice nada', () => {
    expect(run('squat', [{ depth: -4.9 }])).toEqual([]);
    expect(run('squat', [{ depth: -9 }, { depth: 3 }, { depth: 3 }])).toEqual([]);
  });

  test('solo cuentan las que traen la medida', () => {
    const [tip] = run('squat', [{ depth: -9 }, { depth: null }, { depth: null }]);
    expect(tip.title).toBe('Baja un poco más');
  });

  test('las dudosas y las fallidas no cuentan', () => {
    const measures = [{ depth: 3 }, { depth: -20 }, { depth: -20 }];
    const a = set('squat', [{}, { doubt: 'hidden' }, { failed: true }]);
    expect(advice(a, body(measures), NO_ATHLETE, 100)).toEqual([]);
  });
});

describe('inclinación en sentadilla', () => {
  const over = SQUAT_LEAN + 14;

  test('con poca espinilla pide que las rodillas avancen', () => {
    const [tip] = run('squat', [{ lean: over, shin: 18 }]);
    expect(tip.title).toBe('Deja que las rodillas avancen');
    expect(tip.text).toContain(`${Math.round(over)}°`);
    expect(tip.text).toContain(`${Math.round(SQUAT_LEAN)}°`);
    expect(tip.text).toContain('18°');
    expect(tip.text).toContain('10 cm');
    expect(tip.evidence).toEqual(['fry-2003', 'gomes-2022', 'lee-2019', 'pangan-2021']);
  });

  test.each([[25], [null]])('con la espinilla en %s pide el pecho arriba', (shin) => {
    const [tip] = run('squat', [{ lean: over, shin }]);
    expect(tip.title).toBe('Mantén el pecho arriba');
    expect(tip.evidence).toEqual([]);
  });

  test('dentro de 10 grados o sin proporciones no opina', () => {
    expect(run('squat', [{ lean: SQUAT_LEAN + 9.9, shin: 18 }])).toEqual([]);
    const a = set('squat', [{}]);
    expect(advice(a, body([{ lean: 80, shin: 18 }], null), NO_ATHLETE, 100)).toEqual([]);
  });

  test('usa la mediana', () => {
    const measures = [{ lean: over }, { lean: SQUAT_LEAN }, { lean: SQUAT_LEAN }];
    expect(run('squat', measures)).toEqual([]);
  });

  test('las que no llegaron al paralelo, o no se sabe, no se comparan', () => {
    expect(titles(run('squat', [{ depth: -20, lean: over, shin: 18 }]))).toEqual(['Baja un poco más']);
    expect(run('squat', [{ depth: null, lean: over, shin: 18 }])).toEqual([]);
  });

  test('la espinilla sale de las mismas repeticiones que la espalda', () => {
    const measures = [{ depth: -12, shin: 20 }, { depth: 6, lean: over, shin: 33 }, { depth: -12, shin: 20 }];
    const said = titles(run('squat', measures));
    expect(said).toContain('Mantén el pecho arriba');
    expect(said).not.toContain('Deja que las rodillas avancen');
  });

  test('sin kilos solo opina si se pasa hasta con la barra sola', () => {
    const light = squatLean(BUILD, { shin: 30, kg: 20, heightCm: null });
    expect(light).toBeGreaterThan(SQUAT_LEAN);
    const between = [{ lean: SQUAT_LEAN + 10.5, shin: 18 }];
    expect(titles(run('squat', between))).toEqual(['Deja que las rodillas avancen']);
    expect(run('squat', between, {}, null)).toEqual([]);
    const [tip] = run('squat', [{ lean: light + 10.5, shin: 18 }], {}, null);
    expect(tip.title).toBe('Deja que las rodillas avancen');
    expect(tip.text).toMatch(new RegExp(`le tocan entre \\d+° y ${Math.round(light)}°, según el peso; tu espinilla`));
  });

  test('con molestia de rodilla no se le pide avanzarla, enderezarse ni bajar más', () => {
    const sore = { soreKnee: true };
    for (const shin of [18, 30, null]) expect(run('squat', [{ lean: over, shin }], sore)).toEqual([]);
    expect(run('squat', [{ depth: -15 }], sore)).toEqual([]);
  });

  test('con molestia y la rodilla muy adelante avisa aunque la espalda esté bien', () => {
    const sore = { soreKnee: true };
    const [knee] = run('squat', [{ shin: 35 }], sore);
    expect(knee.title).toBe('Cuida la rodilla');
    expect(knee.text).toContain('35°');
    expect(knee.text).toContain('profesional');
    expect(knee.evidence).toEqual(['pereira-2022']);
    expect(run('squat', [{ shin: 34.9, lean: SQUAT_LEAN }], sore)).toEqual([]);
    expect(run('squat', [{ shin: 35 }])).toEqual([]);
    // Sentarse atrás inclina más: no puede ir junto con «pecho arriba».
    expect(titles(run('squat', [{ shin: 36, lean: over }], sore))).toEqual(['Cuida la rodilla']);
  });
});

describe('cadera al arrancar un peso muerto', () => {
  test('muy acostada pide la cadera abajo; muy sentada, arriba', () => {
    const [down] = run('deadlift', [{ lean: PULL_LEAN + 11 }]);
    expect(down.title).toBe('Arranca con la cadera más abajo');
    expect(down.text).toContain(`${Math.round(PULL_LEAN + 11)}°`);
    expect(down.evidence).toEqual([]);
    const [up] = run('deadlift', [{ lean: PULL_LEAN - 11 }]);
    expect(up.title).toBe('Arranca con la cadera más arriba');
  });

  test('dentro de 10 grados, en sumo o sin proporciones no opina', () => {
    expect(run('deadlift', [{ lean: PULL_LEAN + 9.9 }])).toEqual([]);
    expect(run('deadlift', [{ lean: PULL_LEAN - 9.9 }])).toEqual([]);
    expect(run('deadlift', [{ lean: PULL_LEAN + 20 }], { style: 'sumo' })).toEqual([]);
    expect(advice(set('deadlift', [{}]), body([{ lean: 89 }], null), PULLER, 100)).toEqual([]);
  });

  test('si no ha dicho cómo jala, no se supone convencional', () => {
    expect(run('deadlift', [{ lean: 42 }], { style: null })).toEqual([]);
    expect(bodyNote(set('deadlift', [{}]), body([{ lean: 42 }]), NO_ATHLETE, 100)).toBeNull();
  });
});

describe('la cadera sube antes', () => {
  test.each<Lift>(['squat', 'deadlift'])('en %s, en la mitad o más', (lift) => {
    const [tip] = run(lift, [{ tip: 10 }, { tip: 2 }]);
    expect(tip.title).toBe('La cadera sube antes que la barra');
    expect(tip.text).toContain('10°');
    expect(tip.text).not.toContain('cansancio');
    // El estudio habla del cansancio: aquí no aplica.
    expect(tip.evidence).toEqual([]);
  });

  test('solo en las dos últimas de 4 o más es cansancio', () => {
    for (const n of [4, 5]) {
      const measures = [...times(n - 2, { tip: 1 }), { tip: 12 }, { tip: 14 }];
      const [tip] = run('squat', measures);
      expect(tip.title).toBe('La cadera sube antes que la barra');
      expect(tip.text).toContain('cansancio');
      expect(tip.text).toContain('13°');
      expect(tip.evidence).toEqual(['bakhshinejad-2025']);
    }
  });

  test('por debajo de 10, o en una sola de cuatro, no dice nada', () => {
    expect(run('squat', [{ tip: 9.9 }])).toEqual([]);
    expect(run('squat', [{ tip: 1 }, { tip: 1 }, { tip: 1 }, { tip: 20 }])).toEqual([]);
    expect(run('bench', [{ tip: 30 }])).toEqual([]);
  });
});

describe('barra hacia adelante', () => {
  test('cada levantamiento con su título', () => {
    const [pull] = run('deadlift', [{ forwardCm: 8 }]);
    expect(pull.title).toBe('Pega la barra al cuerpo');
    expect(pull.text).toContain('8 cm');
    expect(pull.evidence).toEqual(['kristiansen-2019']);
    expect(titles(run('squat', [{ forwardCm: 8 }]))).toEqual(['Lleva la barra sobre el medio pie']);
  });

  test('en 5 cm no dice nada', () => {
    expect(run('squat', [{ forwardCm: 5 }])).toEqual([]);
  });
});

const bench = (reps: Partial<Rep>[], athlete: Partial<Athlete> = {}) =>
  advice(set('bench', reps), null, { ...NO_ATHLETE, ...athlete }, 80);

describe('banca', () => {
  test('pausa corta, solo a quien compite', () => {
    const [tip] = bench([{ pauseS: 0.28 }], { competes: true });
    expect(tip.title).toBe('Practica la pausa en el pecho');
    expect(tip.text).toContain('0.2 s');
    expect(tip.evidence).toEqual([]);
    expect(bench([{ pauseS: 0.3 }], { competes: true })).toEqual([]);
    expect(bench([{ pauseS: 0 }])).toEqual([]);
    expect(bench([{ pauseS: null }], { competes: true })).toEqual([]);
    expect(bench([{ pauseS: 0.1 }], { competes: true, soreShoulder: true })).toEqual([]);
  });

  test('bajada de menos de un segundo', () => {
    const [tip] = bench([{ downS: 0.7 }, { downS: 1.4 }]);
    expect(tip.title).toBe('Baja con más control');
    expect(tip.text).toContain('0.7 s');
    expect(tip.evidence).toEqual(['madsen-1984', 'mausehund-2023']);
    expect(bench([{ downS: 1 }])).toEqual([]);
    expect(bench([{ downS: null }])).toEqual([]);
  });

  test('agarre muy abierto con molestia de hombro', () => {
    const wide = { gripCm: 72, shouldersCm: 41, soreShoulder: true };
    const [tip] = bench([{}], wide);
    expect(tip.title).toBe('Cierra un poco el agarre');
    expect(tip.text).toContain('1.76 veces');
    expect(tip.text).toContain('61 cm');
    expect(tip.evidence).toEqual(['noteboom-2024']);
    expect(bench([{}], { ...wide, gripCm: 61.5 })).toEqual([]);
    expect(bench([{}], { ...wide, soreShoulder: false })).toEqual([]);
    expect(bench([{}], { ...wide, shouldersCm: null })).toEqual([]);
    expect(bench([{}], { ...wide, shouldersCm: 0 })).toEqual([]);
  });
});

describe('despegue', () => {
  const pull = (lift: Lift, reps: Partial<Rep>[]) => advice(set(lift, reps), null, NO_ATHLETE, 100);

  test('frenarse en el primer cuarto de la última que cuenta', () => {
    const [tip] = pull('deadlift', [{}, { stickPct: 25 }, { doubt: 'cut' }]);
    expect(tip.title).toBe('Trabaja el despegue');
    expect(tip.text).toContain('En la 2');
    expect(tip.text).toContain('25 %');
    expect(tip.evidence).toEqual([]);
  });

  test('más arriba, antes de la última o en otro levantamiento no', () => {
    expect(pull('deadlift', [{ stickPct: 26 }])).toEqual([]);
    expect(pull('deadlift', [{ stickPct: 10 }, {}])).toEqual([]);
    expect(pull('squat', [{ stickPct: 10 }])).toEqual([]);
  });
});

const plain = (lift: Lift, reps: Partial<Rep>[]) => advice(set(lift, reps), null, NO_ATHLETE, 100);

describe('recorrido corto', () => {
  test('dice cuáles', () => {
    const [one] = plain('squat', [{}, { rangeCm: 40 }]);
    expect(one.title).toBe('Termina antes de acortar');
    expect(one.text).toContain('La 2 se quedó corta.');
    expect(one.evidence).toEqual(['pallares-2021']);
    const [two] = plain('squat', [{}, { rangeCm: 40 }, { rangeCm: 40 }]);
    expect(two.text).toContain('La 2 y la 3 se quedaron cortas.');
  });

  test('si no fueron las del final, cortar la serie no ayuda: baja el peso', () => {
    for (const reps of [[{ rangeCm: 40 }, {}], [{}, { rangeCm: 40 }, {}, { rangeCm: 40 }]]) {
      const [tip] = plain('squat', reps);
      expect(tip.title).toBe('Hazlas todas completas');
      expect(tip.text).toContain('Baja el peso hasta que todas lleguen igual');
      expect(tip.text).not.toContain('corta la serie');
    }
    // La última no subió: la corta de antes sí fue del final.
    const [last] = plain('squat', [{}, { rangeCm: 40 }, { failed: true }]);
    expect(last.title).toBe('Termina antes de acortar');
  });

  test('un 4 % menos no es corta', () => {
    expect(plain('squat', [{}, { rangeCm: 48 }])).toEqual([]);
  });
});

describe('cercanía al límite', () => {
  const fatigue = (last: number, lift: Lift = 'squat') => plain(lift, [{ speed: 1 }, { speed: last }]);

  test.each([
    [0.8, 'unas pocas'],
    [0.71, 'unas pocas'],
    [0.7, 'una o dos'],
    [0.6, 'una o dos'],
    [0.59, 'casi al fallo'],
  ])('con la última a %f m/s: %s', (speed, words) => {
    const [tip] = fatigue(speed);
    expect(tip.title).toBe('Qué tan cerca estuviste del límite');
    expect(tip.text).toContain(words);
    expect(tip.evidence).toEqual(['bakhshinejad-2025', 'helms-2017']);
  });

  test('menos de 20 % no dice nada', () => {
    expect(fatigue(0.81)).toEqual([]);
  });

  test.each<[Lift, number]>([
    ['squat', 0.26],
    ['bench', 0.13],
    ['deadlift', 0.17],
  ])('en %s, a %f m/s ya es velocidad de máximo', (lift, speed) => {
    expect(fatigue(speed, lift)[0].text).toContain('velocidad de máximo');
    expect(fatigue(speed + 0.01, lift)[0].text).not.toContain('velocidad de máximo');
  });

  test('si hubo un intento que no subió, no dice que quedaban más', () => {
    const a = { ...set('squat', [{ speed: 1 }, { speed: 0.75 }]), missed: true };
    const [tip] = advice(a, null, NO_ATHLETE, 100);
    expect(tip.text).toContain('La última completa');
    expect(tip.text).not.toContain('quedaban');
  });
});

describe('cuántas y en qué orden', () => {
  test('las tres primeras que apliquen', () => {
    const low = { depth: -10, tip: 15, forwardCm: 9 };
    const over = { depth: 2, lean: SQUAT_LEAN + 15, shin: 15, tip: 15, forwardCm: 9 };
    expect(titles(run('squat', [low, over]))).toEqual([
      'Baja un poco más',
      'Deja que las rodillas avancen',
      'La cadera sube antes que la barra',
    ]);
  });

  test('una sola repetición basta', () => {
    expect(titles(run('squat', [{ forwardCm: 6 }]))).toHaveLength(1);
  });

  test('sin datos no hay nada', () => {
    expect(advice(set('squat', []), null, NO_ATHLETE, null)).toEqual([]);
    expect(run('squat', [{}, {}])).toEqual([]);
    const blank = { downS: null, pauseS: null };
    expect(plain('bench', [blank, blank])).toEqual([]);
  });
});

describe('lo que le toca a su cuerpo', () => {
  const note = (
    lean: number | null,
    build: Build | null = BUILD,
    lift: Lift = 'squat',
    athlete = PULLER,
    kg: number | null = 100,
  ) => bodyNote(set(lift, [{}]), body([reached(lift, { lean })], build), athlete, kg);
  const leanFor = (build: Build) => squatLean(build, { shin: 30, kg: 100, heightCm: null });

  test('cerca: es lo normal', () => {
    const text = note(SQUAT_LEAN + 9.9);
    expect(text).toContain(`A tu cuerpo le tocan cerca de ${Math.round(SQUAT_LEAN)}°`);
    expect(text).toContain('normal para ti');
    expect(text).not.toContain('muslo');
  });

  test('lejos: los dos números y nada más', () => {
    const text = note(SQUAT_LEAN + 11);
    expect(text).toContain(`${Math.round(SQUAT_LEAN + 11)}°`);
    expect(text).toContain(`${Math.round(SQUAT_LEAN)}°`);
    expect(text).not.toContain('normal');
  });

  test('sin kilos da el rango según el peso', () => {
    const text = note(SQUAT_LEAN, BUILD, 'squat', PULLER, null);
    expect(text).toMatch(/A tu cuerpo le tocan entre (\d+)° y (\d+)°, según el peso: está dentro de lo normal para ti/);
  });

  test('más derecho de lo que le toca está bien; un cuarto de sentadilla no se compara', () => {
    expect(note(SQUAT_LEAN - 6)).toContain('vas más derecho, y está bien');
    expect(note(SQUAT_LEAN - 4)).toContain('dentro de lo normal');
    expect(note(PULL_LEAN - 11, BUILD, 'deadlift')).not.toMatch(/normal|bien/);
    const quarter = body([{ depth: -50, lean: 16 }]);
    expect(bodyNote(set('squat', [{}]), quarter, NO_ATHLETE, 100)).toBeNull();
  });

  test('explica el muslo largo y el corto', () => {
    const long = { ...BUILD, thigh: 0.86 };
    expect(note(leanFor(long), long)).toMatch(/muslo es largo.*de cada 10.*inclinarte más/);
    const short = { ...BUILD, thigh: 0.67 };
    expect(note(leanFor(short), short)).toMatch(/muslo es corto.*más derecho/);
    // Solo cuando explica que es normal, y nunca para enderezar a quien le molesta la rodilla.
    expect(note(leanFor(long) - 8, long)).not.toContain('muslo');
    expect(note(leanFor(long) + 12, long)).not.toContain('muslo');
    expect(note(leanFor(short), short, 'squat', { ...PULLER, soreKnee: true })).not.toContain('muslo');
  });

  test('en peso muerto convencional habla del arranque', () => {
    expect(note(PULL_LEAN, BUILD, 'deadlift')).toContain('Al arrancar');
    expect(note(PULL_LEAN, BUILD, 'deadlift', { ...NO_ATHLETE, style: 'sumo' })).toBeNull();
  });

  test('sin medida o sin proporciones es null', () => {
    expect(note(null)).toBeNull();
    expect(note(40, null)).toBeNull();
    expect(note(40, BUILD, 'bench')).toBeNull();
    expect(bodyNote(set('squat', [{}]), null, NO_ATHLETE, 100)).toBeNull();
  });
});

describe('con cualquier medida', () => {
  const maybe = (min: number, max: number) => fc.option(fc.double({ min, max, noNaN: true }), { nil: null });
  const reps = fc.array(
    fc.record({
      rep: fc.record({
        rangeCm: fc.double({ min: 0, max: 80, noNaN: true }),
        speed: fc.double({ min: 0, max: 1.5, noNaN: true }),
        downS: maybe(0, 4),
        pauseS: maybe(0, 3),
        stickPct: maybe(0, 100),
        doubt: fc.constantFrom<Rep['doubt']>(null, 'hidden', 'cut'),
        failed: fc.boolean(),
      }),
      body: fc.record({
        depth: maybe(-40, 40),
        lean: maybe(0, 90),
        shin: maybe(-5, 50),
        tip: maybe(-10, 40),
        forwardCm: maybe(0, 30),
      }),
    }),
    { maxLength: 8 },
  );
  const athlete = fc.record({
    heightCm: maybe(140, 210),
    kneeCm: fc.constant(null),
    hipCm: fc.constant(null),
    shoulderCm: fc.constant(null),
    style: fc.constantFrom<Athlete['style']>(null, 'conventional', 'sumo'),
    competes: fc.boolean(),
    gripCm: maybe(20, 100),
    shouldersCm: maybe(0, 60),
    soreShoulder: fc.boolean(),
    soreKnee: fc.boolean(),
  });
  const build = fc.option(
    fc.record({
      thigh: fc.double({ min: 0.55, max: 1, noNaN: true }),
      shank: fc.double({ min: 0.6, max: 1, noNaN: true }),
      seen: fc.constant(null),
      source: fc.constantFrom<Build['source']>('video', 'tape'),
    }),
    { nil: null },
  );

  test('los textos salen limpios y las citas existen', async () => {
    await fc.assert(
      fc.property(
        fc.constantFrom<Lift>('squat', 'bench', 'deadlift'),
        reps,
        athlete,
        build,
        fc.boolean(),
        maybe(20, 300),
        (lift, list, who, shape, seen, kg) => {
          const a = set(lift, list.map((r) => r.rep));
          const b = seen ? body(list.map((r) => r.body), shape) : null;
          const tips = advice(a, b, who, kg);
          expect(tips.length).toBeLessThanOrEqual(3);
          const said = titles(tips);
          const worse = ['Baja un poco más', 'Deja que las rodillas avancen', 'Mantén el pecho arriba'];
          if (who.soreKnee) for (const title of worse) expect(said).not.toContain(title);
          if (who.soreShoulder) expect(said).not.toContain('Practica la pausa en el pecho');
          // Lo que revela una molestia no se escribe en el video.
          for (const t of tips) expect(!!t.personal).toBe(/molesta/.test(t.text));
          const note = bodyNote(a, b, who, kg);
          const texts = [...tips.flatMap((t) => [t.title, t.text]), ...(note === null ? [] : [note])];
          for (const text of texts) expect(text).not.toMatch(/NaN|undefined|null|Infinity| {2}/);
          for (const id of tips.flatMap((t) => t.evidence)) expect(TECHNIQUE_EVIDENCE[id].id).toBe(id);
        },
      ),
      { numRuns: 500 },
    );
  });

  test('cada estudio tiene su enlace y todo DOI forma de DOI', () => {
    for (const [id, study] of Object.entries(TECHNIQUE_EVIDENCE)) {
      expect(study.id).toBe(id);
      if (study.doi) expect(study.doi).toMatch(/^10\.\d{4,9}\/\S+$/);
      else expect(study.url).toMatch(/^https:\/\//);
    }
  });
});
