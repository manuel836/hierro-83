/** El peso del día en el entreno: qué video cuenta, a cuánto cambia y que no se cambie dos veces. */
import * as fc from 'fast-check';
import { beforeEach, describe, expect, test, vi } from 'vitest';
import type { PlannedSet } from '../lib/programs/types';
import { prefillSet, type PrefillInput } from '../lib/sessions/planned';
import type { PreviousSet, SessionDetail, SessionExerciseRow, SetRow } from '../lib/sessions/store';
import { keepChoices, readChoices, todayFor, todayText, tuneLoad, type Choice, type Reading, type Today } from '../lib/sessions/today-load';
import { addDays } from '../lib/stats/calendar';
import { TECHNIQUE_EVIDENCE } from '../lib/technique/evidence';
import type { LoggedRep, LoggedSet } from '../lib/technique/log';

const TODAY = '2026-06-15';
const SQUAT = 'sentadilla';
type Workout = Pick<SessionDetail, 'sets' | 'exercises' | 'previous'>;

const done = (n: number, kg: number, over: Partial<SetRow> = {}): SetRow => ({
  client_id: `s${n}`, session_id: 'x', user_id: '', exercise_id: SQUAT, set_index: n, side: 'both', weight_kg: kg,
  reps: 5, rir: 2, is_warmup: false, set_type: 'normal', notes: '', ...over,
});
const film = (id: string, ago: number, kg: number, up: number, setClientId: string | null = null, over: Partial<LoggedRep> = {}): LoggedSet => ({
  clientId: id, setClientId, lift: 'squat', kg, day: addDays(TODAY, -ago), thigh: null,
  reps: [{ cm: 60, up, down: 1, pause: null, drift: 2, depth: null, lean: null, mark: null, ...over }],
});
/** El video de la serie `n` de hoy. */
const now = (n: number, up: number, kg = 140, over: Partial<LoggedRep> = {}) => film(`v${n}`, 0, kg, up, `s${n}`, over);
const before = [film('a', 4, 140, 0.5), film('b', 8, 140, 0.5)];
const marks = (...kg: (number | null)[]): Partial<PlannedSet>[] => kg.map((weightKg) => ({ reps: 5, weightKg }));
const session = (sets: SetRow[], planned: Partial<PlannedSet>[] = [], over: Partial<SessionExerciseRow> = {}, previous: Partial<PreviousSet>[] = []) =>
  ({
    sets,
    exercises: [{ exercise_id: SQUAT, position: 0, planned_sets: planned, target_sets: 4, ...over }],
    previous: { [SQUAT]: previous },
  }) as Workout;
const look = (workout: Workout, log: LoggedSet[], saved?: Choice) => todayFor(workout, SQUAT, [...log, ...before], saved);
const label = (...args: Parameters<typeof look>) => look(...args).offer?.label ?? null;
/** Con lo que se rellena la serie que sigue. */
const following = (workout: Workout, choice: Choice | null, over: Partial<PrefillInput> = {}) =>
  prefillSet({
    planned: workout.exercises[0].planned_sets, target: { repMin: 4, repMax: 6, rir: 2 }, today: workout.sets, previous: [],
    lastSet: null, equipment: ['barra'], name: 'Sentadilla', bodyweight: false, adjust: choice, ...over,
  });

describe('qué video dice cómo viene', () => {
  test('la primera serie, más lenta: propone 5 % menos', () => {
    const workout = session([done(0, 60, { is_warmup: true }), done(1, 140)]);
    expect(look(workout, [now(1, 0.4)]).reading).toEqual({
      kind: 'slower', diff: -0.1, days: 2, analysisId: 'v1', kg: 140, number: 1, change: -0.05,
    });
  });

  test('más rápida: la mitad hacia arriba; igual o demasiado, nada', () => {
    const change = (up: number) => look(session([done(1, 140)]), [now(1, up)]).reading?.change;
    expect([change(0.58), change(0.5), change(0.7)]).toEqual([0.025, 0, 0]);
  });

  test('entre las dos primeras, la más pesada y luego la última; la tercera ya es cansancio', () => {
    const workout = session([done(1, 140), done(2, 140), done(3, 140)]);
    expect(look(workout, [now(1, 0.4), now(2, 0.4), now(3, 0.4)]).reading).toMatchObject({ analysisId: 'v2', number: 2 });
    expect(look(workout, [now(1, 0.4, 145), now(2, 0.4)]).reading).toMatchObject({ analysisId: 'v1' });
    expect(look(workout, [now(3, 0.4)]).reading).toMatchObject({ kind: 'tired', number: 3, change: 0 });
    // La que no se pudo medir no tapa a la que sí.
    expect(look(workout, [now(1, 0.4), now(2, 0.4, 140, { mark: 'doubt' })]).reading).toMatchObject({ analysisId: 'v1' });
  });

  test('sin video de hoy, con un dropset, otro ejercicio o en descarga no dice nada', () => {
    const quiet = (workout: Workout, log = [now(1, 0.4)], id = SQUAT) => todayFor(workout, id, [...log, ...before]);
    for (const today of [
      quiet(session([done(1, 140)]), []),
      quiet(session([done(1, 140, { set_type: 'drop' })])),
      quiet(session([done(1, 140)]), undefined, 'banca'),
      quiet(session([done(1, 140)], [{ reps: 5, weightKg: null, deload: true }])),
    ]) {
      expect(today).toEqual({ reading: null, choice: null, dropped: false, offer: null });
      expect(todayText(today)).toBeNull();
    }
  });

  test('subir rápido no basta si la serie le costó de más', () => {
    const kind = (set: Partial<SetRow>, over: Partial<LoggedRep>[] = [], exercise: Partial<SessionExerciseRow> = {}, planned: Partial<PlannedSet>[] = []) => {
      const video = now(1, 0.58);
      video.reps.push(...over.map((one) => ({ ...video.reps[0], up: 0.3, ...one })));
      const today = look(session([done(1, 140, set)], planned, exercise), [video]);
      expect(today.offer === null).toBe(today.reading?.kind === 'hard');
      return today.reading?.kind;
    };
    expect(kind({})).toBe('faster');
    expect(kind({ rir: null })).toBe('faster');
    expect(kind({}, [{ mark: 'failed' }])).toBe('hard');
    expect(kind({ set_type: 'failure' })).toBe('hard');
    expect(kind({ rir: 0 })).toBe('hard');
    expect(kind({ rir: 1 }, [], { target_rir: 2 })).toBe('hard');
    expect(kind({ rir: 1 }, [], {}, marks(140, 140).map((set) => ({ ...set, rir: 1 })))).toBe('faster');
    expect(kind({ reps: 3 }, [], { target_rep_min: 4 })).toBe('hard');
    expect(kind({ reps: 4 }, [], {}, marks(140, 140))).toBe('hard');
  });

  test('una serie ligera se reconoce por su programa o por la vez anterior, aunque no grabe las pesadas', () => {
    const kind = (...args: Parameters<typeof session>) => look(session(...args), [now(1, 0.4)]).reading?.kind;
    expect(kind([done(1, 140)], [{ reps: 5, weightKg: 140, pct: 80 }, ...marks(140)])).toBe('slower');
    expect(kind([done(1, 140)], [{ reps: 5, weightKg: 140, pct: 55 }, ...marks(200)])).toBe('light');
    expect(kind([done(1, 140)], [], {}, [{ weightKg: 230, reps: 2, rir: 1 }])).toBe('light');
  });
});

test('el peso cambia en discos que existen: un escalón al menos, y nada si es demasiado', async () => {
  expect([140, 142.5, 100, 60, 50, 141].map((kg) => tuneLoad(kg, -0.05))).toEqual([132.5, 135, 95, 57.5, 47.5, 135]);
  expect([140, 100, 50, 200, 101].map((kg) => tuneLoad(kg, 0.025))).toEqual([142.5, 102.5, 52.5, 205, 102.5]);
  expect([tuneLoad(30, -0.05), tuneLoad(40, 0.025), tuneLoad(141.2, 0)]).toEqual([30, 40, 141.2]);
  await fc.assert(
    fc.property(fc.integer({ min: 200, max: 1600 }).map((n) => n / 4), fc.constantFrom(-0.05, 0.025), (kg, change) => {
      const next = tuneLoad(kg, change);
      expect(next % 2.5).toBe(0);
      expect(Math.sign(next - kg)).toBe(Math.sign(change));
      expect(Math.abs(next - kg) / kg).toBeLessThanOrEqual(change < 0 ? 0.07 : 0.05);
    }),
  );
});

describe('lo que se ofrece', () => {
  const slow = [now(1, 0.4)];
  const fast = [now(1, 0.58)];

  test('dice el peso si lo que falta lleva uno solo; si no, cuánto', () => {
    expect(label(session([done(1, 140)]), slow)).toBe('Bajar a 132.5 kg');
    expect(label(session([done(1, 140)]), fast)).toBe('Subir a 142.5 kg');
    expect(label(session([done(1, 140)], marks(140, 150, 150)), slow)).toBe('Bajar a 142.5 kg');
    expect(label(session([done(1, 140)], marks(140, 150, 160)), slow)).toBe('Bajar 5 %');
    expect(label(session([done(1, 140)], marks(140, 150, 160)), fast)).toBe('Subir 2.5 %');
    // El dropset no marca el peso de la que sigue.
    expect(label(session([done(1, 140), done(2, 100, { set_type: 'drop' })]), slow)).toBe('Bajar a 132.5 kg');
  });

  test('nada si ya no faltan series', () => {
    expect(label(session([done(1, 140), done(2, 140)], marks(140, 140)), slow)).toBeNull();
    expect(label(session([done(1, 140), done(2, 140)], [], { target_sets: 2 }), slow)).toBeNull();
  });

  test('nada si ya había cambiado el peso por su cuenta: ni «bajar» a más ni bajar dos veces', () => {
    const light = { ...now(1, 0.45, 125) };
    const past = [film('c', 4, 125, 0.55), film('d', 8, 125, 0.55)];
    expect(todayFor(session([done(1, 125)], marks(140, 140, 140)), SQUAT, [light, ...past]).reading?.kind).toBe('slower');
    expect(todayFor(session([done(1, 125)], marks(140, 140, 140)), SQUAT, [light, ...past]).offer).toBeNull();
    expect(label(session([done(1, 150)], marks(140, 140, 140)), [now(1, 0.52, 150)])).toBeNull();
    expect(label(session([done(1, 140), done(2, 130)]), slow)).toBeNull();
    expect(label(session([done(1, 140), done(2, 145)]), fast)).toBeNull();
    // Un escalón de diferencia es el redondeo de los discos.
    expect(label(session([done(1, 140)], marks(141, 141, 141)), slow)).toBe('Bajar a 135 kg');
  });
});

describe('lo que se sugiere después de aceptar', () => {
  test('la que sigue baja una sola vez, digan lo que digan los relojes', () => {
    const first = session([done(1, 140)]);
    const { offer } = look(first, [now(1, 0.4)]);
    expect(following(first, offer!.take)).toMatchObject({
      weightKg: 132.5, reps: 5, reason: '7.5 kg menos: vienes lento.', adjusted: true,
    });
    for (const created_at of [undefined, `${TODAY}T00:00:00.000Z`, '2099-01-01T00:00:00.000Z']) {
      const second = session([done(1, 140), done(2, 132.5, { created_at })]);
      const next = following(second, offer!.take);
      expect(next).toMatchObject({ weightKg: 132.5, reason: 'Como tu serie anterior de hoy.' });
      expect(next.adjusted).toBeUndefined();
    }
  });

  test('si después elige otro peso, la que sigue va con ese', () => {
    const take = look(session([done(1, 140)]), [now(1, 0.4)]).offer!.take;
    expect(following(session([done(1, 140), done(2, 135)]), take)).toMatchObject({ weightKg: 135 });
    const raised = look(session([done(1, 140)]), [now(1, 0.58)]).offer!.take;
    const own = session([done(1, 140), done(2, 145)]);
    const { offer } = look(own, [now(1, 0.58), now(2, 0.35, 145)], raised);
    expect(following(own, offer!.leave)).toMatchObject({ weightKg: 145, reason: 'Como tu serie anterior de hoy.' });
  });

  test('un programa con pesos distintos baja cada uno desde su plan', () => {
    const planned = marks(140, 150, 160);
    const { offer } = look(session([done(1, 140)], planned), [now(1, 0.4)]);
    expect(following(session([done(1, 140)], planned), offer!.take)).toMatchObject({ weightKg: 142.5, reps: 5 });
    expect(following(session([done(1, 140), done(2, 142.5)], planned), offer!.take)).toMatchObject({ weightKg: 152.5, adjusted: true });
  });

  test('la serie «+» conserva lo que pide', () => {
    const planned = [...marks(140), { reps: 3, weightKg: 150, amrap: true }];
    const { offer } = look(session([done(1, 140)], planned), [now(1, 0.4)]);
    expect(following(session([done(1, 140)], planned), offer!.take).reason).toBe('7.5 kg menos. Haz 3 o más.');
  });

  test('dejarlo igual es seguir como iba', () => {
    const free = session([done(1, 140)]);
    expect(following(free, look(free, [now(1, 0.4)]).offer!.leave)).toMatchObject({ weightKg: 140, reason: 'Como tu serie anterior de hoy.' });
    const marked = session([done(1, 140)], marks(140, 150));
    expect(following(marked, look(marked, [now(1, 0.4)]).offer!.leave)).toMatchObject({ weightKg: 150, reason: 'Es lo que marca tu programa.' });
  });

  test('lo que se ofrece es lo que se pone', async () => {
    const kilos = fc.integer({ min: 32, max: 100 }).map((n) => n * 2.5);
    await fc.assert(
      fc.property(kilos, fc.array(kilos, { maxLength: 3 }), fc.constantFrom(0.4, 0.58), (kg, rest, up) => {
        const workout = session([done(1, kg)], rest.length ? marks(kg, ...rest) : []);
        const log = [now(1, up, kg), film('c', 4, kg, 0.5), film('d', 8, kg, 0.5)];
        const { offer } = todayFor(workout, SQUAT, log);
        const kilosSaid = offer?.label.match(/ a ([\d.]+) kg$/)?.[1];
        if (!kilosSaid) return;
        const next = following(workout, offer!.take).weightKg!;
        // Con varias por delante, la que cambia puede no ser la primera.
        expect([Number(kilosSaid), rest[0]]).toContain(next);
        if (!rest.length) expect(next).toBe(Number(kilosSaid));
        expect(Math.sign(Number(kilosSaid) - Math.max(kg, ...rest))).toBeLessThanOrEqual(up < 0.5 ? -1 : 1);
      }),
    );
  });

  test('un mal día no le sube el peso la próxima vez, ni lo regresa', () => {
    const previous = [140, 132.5, 132.5].map((weightKg) => ({ weightKg, reps: 5, rir: 2, side: 'both', setType: 'normal' as const }));
    const next = (repMax: number) => following(session([]), null, { previous, target: { repMin: 3, repMax, rir: 2 } });
    expect(next(6)).toMatchObject({ weightKg: 140, reps: 6 });
    expect(next(5)).toMatchObject({ weightKg: 140, reps: 5, reason: 'Antes de subir, haz todas tus series con este peso.' });
  });
});

describe('un solo cambio al día', () => {
  const one = session([done(1, 140)]);
  const down = look(one, [now(1, 0.4)]).offer!.take;
  const up = look(one, [now(1, 0.58)]).offer!.take;

  test('ya contestado no se vuelve a preguntar, y la siguiente igual de lenta tampoco baja más', () => {
    const today = look(one, [now(1, 0.4)], down);
    expect(today).toMatchObject({ choice: down, dropped: false, offer: null });
    expect(todayText(today)?.text).toBe('Ya cambiaste el peso de lo que falta. Con un ajuste al día basta.');
    const again = look(session([done(1, 140), done(2, 132.5)]), [now(1, 0.4), now(2, 0.42, 132.5)], down);
    expect(again).toMatchObject({ reading: { analysisId: 'v2', kind: 'slower' }, choice: down, offer: null });
    const fine = look(session([done(1, 140), done(2, 132.5)]), [now(1, 0.4), now(2, 0.54, 132.5)], down);
    expect(todayText(fine)).toMatchObject({ title: 'Vienes como siempre', text: 'Con el cambio subiste como siempre: sigue así.' });
  });

  test('aceptó subir y la siguiente salió lenta: ofrece volver a su peso', () => {
    const two = session([done(1, 140), done(2, 142.5)]);
    const log = [now(1, 0.58), now(2, 0.38, 142.5)];
    const today = look(two, log, up);
    expect(today.offer?.label).toBe('Volver a 140 kg');
    expect(todayText(today)).toMatchObject({ title: 'Esta salió más lenta' });
    const back = following(two, today.offer!.take);
    expect(back).toMatchObject({ weightKg: 140, reason: 'De vuelta a tu peso.' });
    expect(back.adjusted).toBeUndefined();
    expect(following(two, today.offer!.leave)).toMatchObject({ weightKg: 142.5, reason: 'Como tu serie anterior de hoy.' });
    // Contestado, ya no insiste.
    for (const saved of [today.offer!.take, today.offer!.leave]) expect(look(two, log, saved)).toMatchObject({ choice: saved, offer: null });
  });

  test('con pesos marcados, volver es volver a su plan', () => {
    const plan = marks(140, 140, 140);
    const taken = look(session([done(1, 140)], plan), [now(1, 0.58)]).offer!.take;
    const two = session([done(1, 140), done(2, 142.5)], plan);
    expect(following(two, taken)).toMatchObject({ weightKg: 142.5, adjusted: true });
    const today = look(two, [now(1, 0.58), now(2, 0.38, 142.5)], taken);
    expect(today.offer?.label).toBe('Volver a 140 kg');
    expect(following(two, today.offer!.take)).toMatchObject({ weightKg: 140, reason: 'Es lo que marca tu programa.' });
    expect(following(two, today.offer!.leave)).toMatchObject({ weightKg: 142.5 });
  });

  test('bajó y la siguiente salió rápida: también puede volver, y no se le ofrece bajar otra vez', () => {
    const two = session([done(1, 140), done(2, 132.5)]);
    const log = [now(1, 0.4), now(2, 0.66, 132.5)];
    const today = look(two, log, down);
    expect(today.offer?.label).toBe('Volver a 140 kg');
    expect(following(two, today.offer!.take)).toMatchObject({ weightKg: 140 });
    expect(look(two, log, today.offer!.take).offer).toBeNull();
  });

  test('si prefirió dejarlo igual, un video nuevo sí vuelve a preguntar', () => {
    const { leave } = look(one, [now(1, 0.4)]).offer!;
    expect(look(one, [now(1, 0.4)], leave).offer).toBeNull();
    const two = session([done(1, 140), done(2, 140)]);
    expect(label(two, [now(1, 0.4), now(2, 0.41)], leave)).toBe('Bajar a 132.5 kg');
  });
});

describe('si se corrige el video o la serie', () => {
  const one = session([done(1, 140)]);
  const up = look(one, [now(1, 0.58)]).offer!.take;

  test('lo aceptado se quita cuando la medida ya no lo pide, y lo dice', () => {
    const today = look(one, [now(1, 0.5)], up);
    expect(today).toMatchObject({ choice: null, dropped: true, offer: null });
    expect(todayText(today)?.text).toMatch(/^La diferencia no pasa .* Quité el cambio de peso que habías aceptado\.$/);
    expect(following(one, today.choice)).toMatchObject({ weightKg: 140 });
  });

  test('con otros kilos se vuelve a preguntar', () => {
    const fixed = session([done(1, 130)]);
    const today = look(fixed, [now(1, 0.68, 130)], up);
    expect(today).toMatchObject({ choice: null, dropped: true });
    expect(today.offer?.label).toBe('Subir a 132.5 kg');
  });

  test('si se borra la serie se quita; si el video no ha cargado, se respeta', () => {
    expect(look(session([]), [now(1, 0.58)], up)).toMatchObject({ reading: null, choice: null });
    expect(look(one, [], up)).toMatchObject({ reading: null, choice: up, dropped: false, offer: null });
  });
});

test('cada respuesta se entiende y cita estudios que existen', () => {
  const kinds: Reading['kind'][] = [
    'slower', 'faster', 'usual', 'hard', 'doubtful', 'unmeasured', 'few', 'different', 'light', 'tired',
  ];
  const texts = kinds.map((kind) => {
    const reading = { kind, diff: -0.1, days: 1, number: 3, analysisId: '', kg: 140, change: 0 };
    return todayText({ reading, choice: null, dropped: false, offer: null } as Today)!;
  });
  expect(new Set(texts.map(({ title }) => title)).size).toBe(kinds.length);
  expect(texts[0].text).toBe('Subiste 0.10 m/s más lento que lo normal en ti con este peso.');
  expect(texts[9].title).toBe('Esta ya fue tu serie 3');
  for (const { evidence } of texts) for (const id of evidence) expect(TECHNIQUE_EVIDENCE[id].id).toBe(id);
  // Con peso marcado avisa que su programa cuenta lo que haga; libre, no hace falta.
  const said = (planned: Partial<PlannedSet>[]) => todayText(look(session([done(1, 140)], planned), [now(1, 0.4)]))!.text;
  expect(said(marks(140, 140))).toContain('tu programa cuenta el peso que hagas');
  expect(said([])).toMatch(/con este peso\. Solo cambia lo que falta hoy\.$/);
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
    const choices = { [SQUAT]: { analysisId: 'v1', said: 'slower 140', change: -0.05, kg: 132.5, done: ['s1'], seen: ['v1'] } };
    keepChoices('uno', choices);
    expect(readChoices('uno')).toEqual(choices);
    expect(readChoices('dos')).toEqual({});
    box.set('h83-hoy', 'roto');
    expect(readChoices('uno')).toEqual({});
  });
});
