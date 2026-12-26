/** Revisiones periódicas: tendencias, sugerencias y su aplicación. */
import { describe, expect, test } from 'vitest';
import {
  applySuggestions,
  LOAD_NOTE_PREFIX,
  type PlanDay,
} from '../lib/planner/apply';
import {
  reviewWeek,
  sessionFeedbackHint,
  type NextExercise,
  type ReviewInput,
} from '../lib/planner/review';
import {
  buildTrends,
  type TrendSession,
  type TrendSet,
} from '../lib/planner/trends';
import type {
  ExerciseTrend,
  PlannerAnswers,
  Suggestion,
  WeeklyAnswers,
  WeeklyData,
} from '../lib/planner/types';

const session = (over: Partial<TrendSession> = {}): TrendSession => ({
  estimatedMax: 100,
  reps: 8,
  rirGap: 0,
  completedSets: 4,
  plannedSets: 4,
  week: 1,
  repsShort: false,
  lighter: false,
  // Con menos peso del previsto siempre faltan kilos (summarize, en trends.ts).
  kgShort: over.lighter ? 10 : 0,
  ...over,
});

/** Una sesión por semana; la última, en la que se revisa. */
const trend = (slug: string, ...sessions: Partial<TrendSession>[]): ExerciseTrend => ({
  slug,
  name: slug,
  sessions: sessions.map((s, i) => session({ week: 4 - sessions.length + i, ...s })),
});

const exercise = (slug: string, over: Partial<NextExercise> = {}): NextExercise => ({
  slug,
  name: slug,
  directGroups: ['pecho'],
  alternatives: [],
  loads: [],
  ...over,
});

const answers = (over: Partial<WeeklyAnswers> = {}): WeeklyAnswers => ({
  recovery: 'good',
  sleep: 'good',
  motivation: 'high',
  stillSore: [],
  pain: [],
  timeOk: true,
  ...over,
});

const plan: PlannerAnswers = {
  goal: 'hypertrophy',
  experience: 'intermediate',
  daysPerWeek: 4,
  minutes: 60,
  equipment: 'gym',
  age: '18-39',
  recovery: 'good',
  currentVolume: null,
  priorities: [],
  soreAreas: [],
  excluded: [],
  unavailable: [],
      missingStations: [],
      favorites: [],
      weekdays: [],
      split: 'auto',
      method: 'auto',
      reps: 'mixed',
      tools: 'mixed',
      supersets: true,
      phase: 'maintenance',
      otherSport: 'none',
      volumePreference: 'normal',
};

const data = (over: Partial<WeeklyData> = {}): WeeklyData => ({
  week: 3,
  weeksTotal: 12,
  doneDays: 4,
  plannedDays: 4,
  weeksSinceDeload: 2,
  trends: [],
  previous: null,
  ...over,
});

const input = (over: Partial<ReviewInput> = {}): ReviewInput => ({
  goal: 'hypertrophy',
  answers: answers(),
  data: data(),
  plan,
  nextWeek: [exercise('press')],
  trainingMax: {},
  roundTo: 2.5,
  ...over,
});

const review = (over: Partial<ReviewInput> = {}) => reviewWeek(input(over));
const ids = (list: Suggestion[]) => list.map((s) => s.id);

describe('buildTrends', () => {
  const set = (over: Partial<TrendSet> = {}): TrendSet => ({
    slug: 'press',
    sessionId: 'a',
    date: '2026-12-01',
    weightKg: 100,
    reps: 1,
    rir: 3,
    isWarmup: false,
    setType: 'normal',
    plannedRir: 2,
    plannedSets: 3,
    plannedWeightKg: null,
    plannedReps: null,
    deload: false,
    week: 1,
    ...over,
  });
  const exercises = [{ slug: 'press', name: 'Press' }];

  test('sin datos devuelve lista vacía', () => {
    expect(buildTrends({ exercises, sets: [] })).toEqual([]);
    expect(buildTrends({ exercises, sets: [set({ isWarmup: true })] })).toEqual([]);
  });

  test('excluye calentamiento y dropsets; 0 kg no estima 1RM', () => {
    const [result] = buildTrends({
      exercises,
      sets: [
        set(),
        set({ weightKg: 200, isWarmup: true }),
        set({ weightKg: 200, setType: 'drop' }),
        set({ weightKg: 0, reps: 5, rir: null }),
      ],
    });
    expect(result.sessions).toMatchObject([
      { estimatedMax: 100, reps: 1, rirGap: 1, completedSets: 2, plannedSets: 3 },
    ]);
  });

  test('ordena por fecha y deja null lo que no se puede saber', () => {
    const [result] = buildTrends({
      exercises,
      sets: [
        set({ sessionId: 'b', date: '2026-12-08', weightKg: 0, reps: 12, plannedRir: null }),
        set(),
      ],
    });
    expect(result.sessions.map((s) => s.estimatedMax)).toEqual([100, null]);
    expect(result.sessions[1]).toMatchObject({ reps: 12, rirGap: null });
  });
});

describe('keep y falta de datos', () => {
  test('sin sesiones lo dice y no inventa', () => {
    const [only, ...rest] = review();
    expect(rest).toEqual([]);
    expect(only.kind).toBe('keep');
    expect(only.reason.text).toContain('Aún faltan sesiones para ajustar cargas');
  });

  test('con avance dice qué va bien', () => {
    const [only] = review({
      data: data({ trends: [trend('press', {}, { estimatedMax: 105 })] }),
    });
    expect(only.reason.text).toContain('Subió tu 1RM estimado en 1');
  });

  test('una sola sesión no mueve cargas', () => {
    expect(ids(review({ data: data({ trends: [trend('press', { rirGap: 4 })] }) }))).toEqual(['keep']);
  });
});

describe('dolor', () => {
  const nextWeek = [
    exercise('press', {
      loads: ['shoulder'],
      alternatives: [
        { slug: 'militar', name: 'Militar', loads: ['shoulder'] },
        { slug: 'cruce', name: 'Cruce', loads: [] },
      ],
    }),
  ];
  const pain = (level: number, before?: number) =>
    review({
      nextWeek,
      answers: answers({ pain: [{ area: 'shoulder', level }] }),
      data: data({
        previous:
          before === undefined
            ? null
            : answers({ pain: [{ area: 'shoulder', level: before }] }),
      }),
    });

  test('límites: 2 nada, 3 y 6 cambian, 7 consulta primero', () => {
    expect(ids(pain(2))).toEqual(['keep']);
    expect(ids(pain(3))).toEqual(['swap:press']);
    expect(ids(pain(6))).toEqual(['swap:press']);
    expect(ids(pain(7))).toEqual(['consult', 'swap:press']);
    expect(pain(3)[0]).toMatchObject({ toSlug: 'cruce' });
  });

  test('4 dos semanas seguidas consulta; 3 no', () => {
    expect(ids(pain(4, 4))).toEqual(['consult', 'swap:press']);
    expect(ids(pain(4, 3))).toEqual(['swap:press']);
    expect(ids(pain(3, 4))).toEqual(['swap:press']);
  });

  test('sin alternativa segura no inventa cambio y lo dice', () => {
    const result = review({
      nextWeek: [exercise('press', { loads: ['shoulder'] })],
      answers: answers({ pain: [{ area: 'shoulder', level: 5 }] }),
    });
    expect(ids(result)).toEqual(['keep:pain:shoulder']);
    expect(result[0].reason.text).toContain('acorta el recorrido');
  });

  test('con dolor no sube la carga del ejercicio', () => {
    const result = review({
      nextWeek: [exercise('press', { loads: ['shoulder'] })],
      answers: answers({ pain: [{ area: 'shoulder', level: 3 }] }),
      data: data({ trends: [trend('press', { rirGap: 3 }, { rirGap: 3 })] }),
    });
    expect(ids(result)).toEqual(['keep:pain:shoulder']);
  });

  test('el máximo de 6 no recorta lo de dolor', () => {
    const many = Array.from({ length: 9 }, (_, i) =>
      exercise(`e${i}`, {
        loads: ['knee'],
        alternatives: [{ slug: `alt${i}`, name: 'Alt', loads: [] }],
      }),
    );
    const result = review({
      nextWeek: many,
      answers: answers({ pain: [{ area: 'knee', level: 8 }] }),
    });
    expect(result).toHaveLength(10);
    expect(result[0].kind).toBe('consult');
  });
});

describe('descarga', () => {
  const has = (over: Partial<ReviewInput>) => ids(review(over)).includes('deload');
  const tired = answers({ recovery: 'poor', sleep: 'poor' });

  test('pide 2 señales; 6 semanas vale media', () => {
    expect(has({ answers: answers({ recovery: 'poor' }) })).toBe(false);
    expect(has({ answers: answers({ recovery: 'poor' }), data: data({ weeksSinceDeload: 6 }) })).toBe(false);
    expect(has({ answers: tired })).toBe(true);
    expect(has({ answers: answers({ motivation: 'low', stillSore: ['pecho', 'espalda'] }) })).toBe(true);
    expect(has({ answers: answers({ motivation: 'low', stillSore: ['pecho'] }) })).toBe(false);
  });

  test('caída del 1RM: 2 % exacto en dos ejercicios', () => {
    const fall = (to: number) =>
      data({
        trends: [
          trend('a', {}, { estimatedMax: to }),
          trend('b', {}, { estimatedMax: to }),
        ],
      });
    const base = answers({ sleep: 'poor' });
    expect(has({ answers: base, data: fall(98) })).toBe(true);
    expect(has({ answers: base, data: fall(98.1) })).toBe(false);
    const other = data({
      trends: [
        trend('a', {}, { estimatedMax: 90, reps: 3 }),
        trend('b', {}, { estimatedMax: 90, reps: 3 }),
      ],
    });
    expect(has({ answers: base, data: other })).toBe(false);
  });

  test('ni en puesta a punto, ni antes de semana reducida, ni al final', () => {
    const meet = { goal: 'powerlifting' as const, answers: tired };
    expect(has({ ...meet, data: data({ week: 9 }) })).toBe(true);
    expect(has({ ...meet, data: data({ week: 10 }) })).toBe(false);
    expect(has({ answers: tired, data: data({ week: 10 }) })).toBe(true);
    expect(has({ answers: tired, nextWeekReduced: true })).toBe(false);
    expect(has({ answers: tired, data: data({ week: 12 }) })).toBe(false);
  });

  test('si la fatiga no puede dar descarga, el keep lo dice', () => {
    const [only] = review({ answers: tired, nextWeekReduced: true });
    expect(only.kind).toBe('keep');
    expect(only.reason.text).toContain('Hay fatiga');
    expect(only.reason.text).not.toContain('no hace falta cambiar');
  });

  test('con descarga no se sube carga ni series', () => {
    const result = review({
      answers: answers({ sleep: 'poor', motivation: 'low' }),
      data: data({ trends: [trend('press', { rirGap: 3 }, { rirGap: 3 }, { rirGap: 3 })] }),
    });
    expect(ids(result)).toEqual(['deload']);
    expect(result[0].reason.evidence).toEqual(['saw-2016', 'coleman-2024', 'deload-2026']);
  });
});

describe('carga en hipertrofia', () => {
  const load = (a: number, b: number) =>
    review({ data: data({ trends: [trend('press', { rirGap: a }, { rirGap: b })] }) })
      .find((s) => s.kind === 'load');

  test('límites de la diferencia media de RIR', () => {
    expect(load(1.4, 1.5)).toBeUndefined();
    expect(load(1.5, 1.5)).toMatchObject({ percent: 2.5 });
    expect(load(2.5, 2.5)).toMatchObject({ percent: 5 });
    expect(load(-1.5, -1.5)).toMatchObject({ percent: -5 });
    expect(load(-1.4, -1.5)).toBeUndefined();
  });

  test('sin RIR en una de las dos no opina', () => {
    const result = review({
      data: data({ trends: [trend('press', { rirGap: null }, { rirGap: 3 })] }),
    });
    expect(ids(result)).toEqual(['keep']);
  });
});

describe('la fuerza, semana contra semana', () => {
  const press = (...sessions: [week: number, max: number][]) =>
    trend('press', ...sessions.map(([week, estimatedMax]) => ({ week, estimatedMax })));

  test('un día ligero en la misma semana no es una caída', () => {
    const twice = press([2, 100], [2, 90], [3, 100], [3, 90]);
    const worn = { answers: answers({ recovery: 'poor' }) };
    expect(ids(review({ ...worn, data: data({ trends: [twice, { ...twice, slug: 'remo' }] }) }))).not.toContain('deload');
    const fell = press([2, 100], [2, 90], [3, 96], [3, 90]);
    expect(ids(review({ ...worn, data: data({ trends: [fell, { ...fell, slug: 'remo' }] }) }))).toContain('deload');
    // Un solo ejercicio que baja no es señal de cansancio.
    expect(ids(review({ ...worn, data: data({ trends: [fell] }) }))).not.toContain('deload');
  });

  test('si bajó y no hay nada que cambiar, lo dice en vez de callarlo', () => {
    const fell = press([2, 100], [3, 95]);
    const [keep] = review({ data: data({ trends: [fell] }) });
    expect(keep).toMatchObject({ id: 'keep' });
    expect(keep.reason.text).toMatch(/Bajó tu 1RM estimado en 1 ejercicio\. Una semana así es normal/);
    const both = review({ data: data({ trends: [fell, { ...fell, slug: 'remo' }] }) })[0];
    expect(both.reason.text).toMatch(/en 2 ejercicios\./);
    expect(review({ data: data({ trends: [press([2, 100], [3, 100])] }) })[0].reason.text).toMatch(/no hace falta cambiar nada/);
  });
});

describe('la barra más lenta en sus videos', () => {
  test('cuenta como una señal de cansancio, y se dice cuál', () => {
    const one = { answers: answers({ recovery: 'poor' }) };
    expect(ids(review(one))).not.toContain('deload');
    const [deload] = review({ ...one, slower: ['squat', 'deadlift'] });
    expect(deload.kind).toBe('deload');
    expect(deload.reason.text).toMatch(/en tus videos la barra subió más lento en sentadilla y peso muerto/);
    // Dos levantamientos lentos siguen siendo una sola señal.
    expect(ids(review({ slower: ['squat', 'deadlift'] }))).not.toContain('deload');
  });

  test('ese levantamiento no sube, aunque su RIR diga que le sobró; los demás sí', () => {
    const easy = [{ rirGap: 1.5 }, { rirGap: 1.5 }];
    const both = {
      goal: 'powerlifting' as const,
      nextWeek: [exercise('squat', { lift: 'squat' }), exercise('bench-press', { lift: 'bench-press' })],
      trainingMax: { squat: 140, 'bench-press': 100 },
      data: data({ trends: [trend('squat', ...easy), trend('bench-press', ...easy)] }),
    };
    expect(ids(review(both))).toEqual(expect.arrayContaining(['max:squat', 'max:bench-press']));
    expect(ids(review({ ...both, slower: ['squat'] }))).not.toContain('max:squat');
    expect(ids(review({ ...both, slower: ['squat'] }))).toContain('max:bench-press');
    const load = {
      nextWeek: [exercise('squat', { lift: 'squat' })],
      data: data({ trends: [trend('squat', { rirGap: 3 }, { rirGap: 3 })] }),
    };
    expect(ids(review(load))).toContain('load:squat');
    expect(ids(review({ ...load, slower: ['squat'] }))).not.toContain('load:squat');
    // Bajar sí se puede.
    const missed = { ...load, data: data({ trends: [trend('squat', { rirGap: -2 }, { rirGap: -2 })] }) };
    expect(review({ ...missed, slower: ['squat'] })[0]).toMatchObject({ id: 'load:squat', percent: expect.any(Number) });
  });
});

describe('máximos en powerlifting', () => {
  const max = (
    sessions: Partial<TrendSession>[],
    from = 100,
    over: Partial<ReviewInput> = {},
  ) =>
    review({
      goal: 'powerlifting',
      nextWeek: [exercise('squat', { lift: 'squat' })],
      trainingMax: { squat: from },
      data: data({ trends: [trend('squat', ...sessions)] }),
      ...over,
    }).find((s) => s.kind === 'max');
  const easy = [{ rirGap: 1.5 }, { rirGap: 1.5 }];
  const missed = { completedSets: 3 };

  test('sube el incremento sin pasar de 2.5 %', () => {
    expect(max(easy)).toMatchObject({ toKg: 102.5 });
    expect(max(easy, 300)).toMatchObject({ toKg: 305 });
    expect(max(easy, 80)).toMatchObject({ toKg: 82 });
    expect(max([{ rirGap: 2 }])).toBeUndefined();
    expect(max([{ rirGap: 1.4 }, { rirGap: 1.5 }])).toBeUndefined();
    expect(max([{ rirGap: 2 }, { rirGap: 2, ...missed }])).toBeUndefined();
  });

  test('baja por RIR o por series sin completar', () => {
    expect(max([{ rirGap: -1.5 }, { rirGap: -1.5 }])).toMatchObject({ toKg: 97.5 });
    expect(max([missed, missed])).toMatchObject({ toKg: 97.5 });
    expect(max([{ rirGap: -2, ...missed }, { rirGap: -2, ...missed }])).toMatchObject({ toKg: 95 });
    expect(max([{}, missed])).toBeUndefined();
  });

  test('en las 2 últimas semanas nunca sube, pero sí baja', () => {
    const late = { data: data({ week: 10, trends: [trend('squat', ...easy)] }) };
    expect(max(easy, 100, late)).toBeUndefined();
    const soon = {
      today: '2026-12-24',
      plan: {
        ...plan,
        powerlifting: {
          maxes: { squat: 100, 'bench-press': 80, deadlift: 120 },
          focus: null,
          stickingPoint: null, deadliftStyle: 'conventional' as const,
          meetDate: '2027-01-07',
        },
      },
    };
    expect(max(easy, 100, soon)).toBeUndefined();
    expect(max([missed, missed], 100, soon)).toMatchObject({ toKg: 97.5 });
  });
});

describe('series', () => {
  const flat = [{}, { estimatedMax: 101 }, { estimatedMax: 99 }];
  const stalledData = (...slugs: string[]) =>
    data({ trends: slugs.map((s) => trend(s, ...flat)) });
  const two = [exercise('press'), exercise('aperturas')];
  const sets = (over: Partial<ReviewInput> = {}) =>
    review({ nextWeek: two, data: stalledData('press', 'aperturas'), ...over })
      .filter((s) => s.kind === 'sets');

  test('estancado 3 sesiones dentro de ±1 %: +2', () => {
    expect(sets()).toMatchObject([{ group: 'pecho', delta: 2 }]);
    expect(sets()[0].reason.text).toContain('no siempre es mejor');
    const moved = data({
      trends: [trend('press', {}, {}, { estimatedMax: 101.1 })],
    });
    expect(sets({ data: moved })).toEqual([]);
    expect(sets({ data: data({ trends: [trend('press', {}, {})] }) })).toEqual([]);
  });

  test('nunca más de 30 % sobre lo que hace', () => {
    expect(sets({ nextWeek: [two[0]] })).toMatchObject([{ delta: 1 }]);
    const few = data({
      trends: [trend('press', ...flat.map((s) => ({ ...s, completedSets: 3 })))],
    });
    expect(sets({ nextWeek: [two[0]], data: few })).toEqual([]);
  });

  test('requiere buena recuperación, sin molestias ni dolor', () => {
    expect(sets({ answers: answers({ recovery: 'fair' }) })).toEqual([]);
    expect(sets({ answers: answers({ stillSore: ['pecho'] }) })).toEqual([]);
    expect(sets({ answers: answers({ pain: [{ area: 'knee', level: 3 }] }) })).toEqual([]);
    expect(sets({ nextWeekReduced: true })).toEqual([]);
  });

  test('máximo 2 músculos, primero los prioritarios', () => {
    const nextWeek = (['pecho', 'espalda', 'hombros'] as const).flatMap((g) => [
      exercise(`${g}1`, { directGroups: [g] }),
      exercise(`${g}2`, { directGroups: [g] }),
    ]);
    const result = sets({
      nextWeek,
      data: stalledData(...nextWeek.map((e) => e.slug)),
      plan: { ...plan, priorities: ['hombros'] },
    });
    expect(result.map((s) => s.id)).toEqual(['sets:hombros', 'sets:pecho']);
  });

  test('adolorido con recuperación regular o mala: −2', () => {
    for (const recovery of ['fair', 'poor'] as const) {
      expect(sets({ answers: answers({ recovery, stillSore: ['pecho'] }) }))
        .toMatchObject([{ delta: -2 }]);
    }
  });

  test('sin tiempo: baja un no prioritario y no sube nada', () => {
    const result = sets({ answers: answers({ timeOk: false }) });
    expect(result).toMatchObject([{ delta: -2 }]);
    expect(result[0].reason.evidence).toEqual(['iversen-2021', 'superset-2025']);
    const kept = review({
      nextWeek: two,
      data: stalledData('press', 'aperturas'),
      plan: { ...plan, priorities: ['pecho'] },
      answers: answers({ timeOk: false }),
    });
    expect(ids(kept)).toEqual(['keep:time']);
  });
});

describe('días', () => {
  const days = (done: number, over: Partial<ReviewInput> = {}) =>
    review({
      data: data({ doneDays: done, plannedDays: 5 }),
      previousDays: { done: 2, planned: 5 },
      ...over,
    }).find((s) => s.kind === 'days');

  test('menos del 60 % dos semanas', () => {
    expect(days(2)).toMatchObject({ daysPerWeek: 3 });
    expect(days(3)).toBeUndefined();
    expect(days(2, { previousDays: { done: 3, planned: 5 } })).toBeUndefined();
    expect(days(2, { previousDays: undefined })).toBeUndefined();
  });

  test('nunca menos de 2', () => {
    expect(days(1, { plan: { ...plan, daysPerWeek: 2 } })).toBeUndefined();
  });
});

describe('sessionFeedbackHint', () => {
  const base = { effort: 'right', energy: 'good', pain: null } as const;

  test('calla si todo va normal y avisa lo demás', () => {
    expect(sessionFeedbackHint(base)).toBeNull();
    expect(sessionFeedbackHint({ ...base, pain: { area: 'knee', level: 2 } })).toBeNull();
    expect(sessionFeedbackHint({ ...base, pain: { area: 'knee', level: 3 } })).toContain('rodilla');
    expect(sessionFeedbackHint({ ...base, pain: { area: 'knee', level: 7 } })).toContain('consulta');
    expect(sessionFeedbackHint({ ...base, effort: 'easy' })).toContain('ligero');
  });
});

describe('applySuggestions', () => {
  const day = (week: number, dayNumber = 1): PlanDay => ({
    week,
    day: dayNumber,
    exercises: [
      {
        slug: 'squat',
        name: 'Sentadilla',
        restS: 180,
        sets: Array.from({ length: 5 }, () => ({ reps: 5, weightKg: 80, pct: 80, rir: 2 })),
      },
      {
        slug: 'curl',
        name: 'Curl',
        restS: 90,
        sets: Array.from({ length: 3 }, () => ({ reps: 10, weightKg: null, rir: 2 })),
      },
    ],
  });
  const days = [day(4), day(5)];
  const context = {
    trainingMaxBefore: { squat: 100 },
    trainingMaxAfter: { squat: 110 },
    roundTo: 2.5,
    directGroups: { squat: ['cuádriceps' as const], curl: ['bíceps' as const] },
  };
  const base = { id: 'x', title: '', reason: { title: '', text: '', evidence: [] } };
  const apply = (s: Suggestion[], over = {}, list = days) =>
    applySuggestions(list, s, { ...context, ...over });

  test('no muta la entrada ni añade días', () => {
    const copy = structuredClone(days);
    const result = apply([
      { ...base, kind: 'load', slug: 'squat', percent: 5 },
      { ...base, kind: 'sets', group: 'bíceps', delta: 2 },
      { ...base, kind: 'deload' },
    ]);
    expect(days).toEqual(copy);
    expect(result.map((d) => d.week)).toEqual([4, 5]);
    expect(apply([{ ...base, kind: 'keep' }])).toEqual(days);
  });

  test('load cambia el peso o deja nota', () => {
    const [first] = apply([{ ...base, kind: 'load', slug: 'squat', percent: 5 }]);
    expect(first.exercises[0].sets[0].weightKg).toBe(85);
    const [noted] = apply([{ ...base, kind: 'load', slug: 'curl', percent: -5 }]);
    expect(noted.exercises[1].notes).toBe(`${LOAD_NOTE_PREFIX}prueba con ~5 % menos.`);
  });

  test('max recalcula desde el porcentaje', () => {
    const [first] = apply([{ ...base, kind: 'max', lift: 'squat', fromKg: 100, toKg: 110 }]);
    expect(first.exercises[0].sets[0].weightKg).toBe(87.5);
  });

  test('sets respeta 6 y 1 y reparte entre sesiones', () => {
    const week = [day(4, 1), day(4, 2)];
    const up = apply([{ ...base, kind: 'sets', group: 'bíceps', delta: 2 }], {}, week);
    expect(up.map((d) => d.exercises[1].sets.length)).toEqual([4, 4]);
    const cap = apply([{ ...base, kind: 'sets', group: 'cuádriceps', delta: 5 }]);
    expect(cap[0].exercises[0].sets).toHaveLength(6);
    const floor = apply([{ ...base, kind: 'sets', group: 'bíceps', delta: -9 }]);
    expect(floor[0].exercises[1].sets).toHaveLength(1);
  });

  test('swap borra los pesos del otro ejercicio', () => {
    const result = apply([
      { ...base, kind: 'swap', slug: 'squat', toSlug: 'prensa', toName: 'Prensa' },
    ]);
    expect(result[1].exercises[0]).toMatchObject({ slug: 'prensa', name: 'Prensa' });
    expect(result[1].exercises[0].sets[0]).toMatchObject({ weightKg: null, pct: null, rir: 2 });
  });

  test('deload solo en la semana siguiente', () => {
    const [next, later] = apply([{ ...base, kind: 'deload' }]);
    expect(next.exercises.map((e) => e.sets.length)).toEqual([3, 2]);
    expect(next.exercises[0].sets[0]).toMatchObject({ weightKg: 72.5, reps: 5, rir: 4 });
    expect(later).toEqual(days[1]);
  });
});

describe('seguridad', () => {
  const lifting = (
    sessions: Partial<TrendSession>[],
    over: Partial<ReviewInput> = {},
    slug = 'squat',
    lift: 'squat' | 'deadlift' = 'squat',
  ) =>
    review({
      goal: 'powerlifting',
      nextWeek: [exercise(slug, { lift, loads: ['knee'] })],
      trainingMax: { [lift]: 100 },
      data: data({ trends: [trend(slug, ...sessions)] }),
      ...over,
    });
  const easy = [{ rirGap: 3 }, { rirGap: 3 }];

  test('1: menos repeticiones o menos peso nunca sube', () => {
    // Corto pero con reserva de sobra: ni sube ni baja.
    const spare = lifting(easy.map((s) => ({ ...s, repsShort: true })));
    expect(ids(spare)).toEqual(['keep']);
    const short = lifting([{ repsShort: true }, { repsShort: true }]);
    expect(short).toMatchObject([{ kind: 'max', toKg: 97.5 }]);
    // Un salto de discos (122.5 previsto, 120 hecho) no baja el máximo.
    const plates = { lighter: true, kgShort: 2.5 };
    expect(ids(lifting([plates, plates]))).toEqual(['keep:max:squat']);
    const light = lifting(easy.map((s) => ({ ...s, lighter: true })));
    expect(ids(light)).toEqual(['keep:max:squat']);
    expect(light[0].reason.text).toContain('menos del peso previsto');
    const tired = lifting([{ lighter: true }, { lighter: true }]);
    expect(tired).toMatchObject([{ kind: 'max', toKg: 97.5 }]);
    expect(tired[0].reason.text).not.toContain('Completaste');
    const press = review({
      data: data({
        trends: [trend('press', { rirGap: 3, repsShort: true }, { rirGap: 3 })],
      }),
    });
    expect(ids(press)).toEqual(['keep']);
  });

  test('1: buildTrends compara con lo previsto', () => {
    const set: TrendSet = {
      slug: 'press', sessionId: 'a', date: '2026-12-01', weightKg: 57.5, reps: 4,
      rir: 2, isWarmup: false, setType: 'normal', plannedRir: 2, plannedSets: 1,
      plannedWeightKg: 60, plannedReps: 5, deload: false, week: 2,
    };
    const exercises = [{ slug: 'press', name: 'Press' }];
    expect(buildTrends({ exercises, sets: [set] })[0].sessions[0]).toMatchObject({
      week: 2, repsShort: true, lighter: true,
    });
    expect(buildTrends({ exercises, sets: [{ ...set, deload: true }] })).toEqual([]);
  });

  test('3: solo sesiones posteriores al ajuste, y cada una pasa el umbral', () => {
    const sessions = [{ rirGap: 3, week: 2 }, { rirGap: 3, week: 3 }];
    expect(lifting(sessions, { lastAdjusted: { squat: 2 } })[0].kind).toBe('keep');
    expect(lifting([{ rirGap: 4 }, { rirGap: 0 }])[0].kind).toBe('keep');
    const press = (a: number, b: number) =>
      review({ data: data({ trends: [trend('press', { rirGap: a }, { rirGap: b })] }) });
    expect(ids(press(4, 0))).toEqual(['keep']);
    expect(ids(press(0, -4))).toEqual(['keep']);
  });

  test('máximo: no vuelve a subir antes de 2 semanas', () => {
    const sessions = easy.map((s) => ({ ...s, week: 3 }));
    const at = (week: number) =>
      lifting(sessions, {
        lastAdjusted: { squat: 2 },
        data: data({ week, trends: [trend('squat', ...sessions)] }),
      })[0].kind;
    expect(at(3)).toBe('keep');
    expect(at(4)).toBe('max');
  });

  test('4: molestia sin zonas conocidas o sin alternativa siempre se atiende', () => {
    const result = review({
      nextWeek: [exercise('propio')],
      answers: answers({ pain: [{ area: 'elbow', level: 3 }] }),
      data: data({ trends: [trend('propio', { rirGap: 3 }, { rirGap: 3 })] }),
    });
    expect(ids(result)).toEqual(['keep:pain:elbow']);
    expect(result[0].reason.text).toContain('si sigue la próxima semana, consulta');
    const free = review({
      nextWeek: [exercise('crunches')],
      answers: answers({ pain: [{ area: 'knee', level: 4 }] }),
    });
    expect(ids(free)).toEqual(['keep:pain:knee']);
  });

  test('prioridad: dolor, descarga, bajar, tiempo, subir, series', () => {
    const result = review({
      nextWeek: [
        exercise('down'),
        exercise('up'),
        exercise('espalda', { directGroups: ['espalda'] }),
      ],
      data: data({
        doneDays: 1,
        trends: [
          trend('down', { rirGap: -2 }, { rirGap: -2 }),
          trend('up', { rirGap: 2 }, { rirGap: 2 }),
        ],
      }),
      previousDays: { done: 1, planned: 4 },
      answers: answers({ timeOk: false, recovery: 'fair', stillSore: ['pecho'] }),
    });
    expect(ids(result)).toEqual([
      'load:down', 'sets:espalda', 'days', 'load:up', 'sets:pecho',
    ]);
  });

  test('5: el sumo se busca por su propio slug y se recalcula', () => {
    const result = lifting(easy, {}, 'sumo-deadlift', 'deadlift');
    expect(result).toMatchObject([{ kind: 'max', lift: 'deadlift', toKg: 102.5 }]);
    const [day] = applySuggestions(
      [{
        week: 4, day: 1,
        exercises: [{
          slug: 'sumo-deadlift', name: 'Sumo', restS: 180,
          sets: [{ reps: 3, weightKg: 80, pct: 80 }],
        }],
      }],
      result,
      { trainingMaxBefore: { deadlift: 100 }, trainingMaxAfter: { deadlift: 95 }, roundTo: 2.5 },
    );
    expect(day.exercises[0].sets[0].weightKg).toBe(75);
  });

  const plain = (week: number, count = 4): PlanDay => ({
    week,
    day: 1,
    exercises: [{
      slug: 'press', name: 'Press', restS: 90,
      sets: Array.from({ length: count }, () => ({ reps: 8, repsMax: 12, weightKg: null, rir: 2 })),
    }],
  });
  const base = { id: 'x', title: '', reason: { title: '', text: '', evidence: [] } };
  const context = {
    trainingMaxBefore: {}, trainingMaxAfter: {}, roundTo: 2.5,
    directGroups: { press: ['pecho' as const] },
  };

  test('2: una sola nota, en la siguiente vez, y sustituye la anterior', () => {
    const up: Suggestion = { ...base, kind: 'load', slug: 'press', percent: 5 };
    const once = applySuggestions([plain(5), plain(4)], [up], context);
    expect(once.map((d) => d.exercises[0].notes)).toEqual([
      undefined, `${LOAD_NOTE_PREFIX}prueba con ~5 % más.`,
    ]);
    const twice = applySuggestions(once, [{ ...up, percent: -5 }], context);
    expect(twice[1].exercises[0].notes).toBe(`${LOAD_NOTE_PREFIX}prueba con ~5 % menos.`);
  });

  test('6: descarga sin peso y sin repetirse', () => {
    const deload: Suggestion[] = [{ ...base, kind: 'deload' }];
    const once = applySuggestions([plain(4)], deload, context);
    expect(once[0].exercises[0]).toMatchObject({
      notes: 'Usa el mismo peso de la semana pasada.',
      sets: [
        { reps: 6, repsMax: 10, rir: 4, deload: true },
        { reps: 6, repsMax: 10, rir: 4, deload: true },
      ],
    });
    expect(applySuggestions(once, deload, context)).toEqual(once);
  });

  test('8: no suma series a semanas reducidas ni de descarga', () => {
    const add: Suggestion[] = [{ ...base, kind: 'sets', group: 'pecho', delta: 2 }];
    const taper = applySuggestions([plain(4), plain(5, 2)], add, context);
    expect(taper.map((d) => d.exercises[0].sets.length)).toEqual([6, 2]);
    const marked = plain(4);
    marked.exercises[0].sets.forEach((s) => (s.deload = true));
    expect(applySuggestions([marked], add, context)).toEqual([marked]);
  });
});

describe('simulación de 6 semanas', () => {
  type Persona = 'exacta' | 'sobrada' | 'corta';

  const program = (): PlanDay[] =>
    Array.from({ length: 7 }, (_, w) =>
      [1, 2].map((d) => ({
        week: w + 1,
        day: d,
        exercises: [
          {
            slug: 'squat', name: 'Sentadilla', restS: 180,
            sets: Array.from({ length: 4 }, () => ({ reps: 5, weightKg: 80, pct: 80, rir: 2 })),
          },
          {
            slug: 'leg-curl', name: 'Curl', restS: 90,
            sets: Array.from({ length: 3 }, () => ({ reps: 8, repsMax: 12, weightKg: null, rir: 2 })),
          },
        ],
      })),
    ).flat();

  function simulate(persona: Persona, goal: 'powerlifting' | 'hypertrophy') {
    let days = program();
    let max = 100;
    const maxes = [max];
    const lastAdjusted: Record<string, number> = {};
    const sets: TrendSet[] = [];
    const accepted: Suggestion[] = [];
    for (let week = 1; week <= 6; week++) {
      for (const day of days.filter((d) => d.week === week)) {
        for (const e of day.exercises) {
          e.sets.forEach((s) => {
            sets.push({
              slug: e.slug,
              sessionId: `${week}-${day.day}`,
              date: `2026-0${week}-0${day.day}`,
              weightKg: s.weightKg ?? 40,
              reps: persona === 'corta' ? s.reps - 1 : s.reps,
              rir: persona === 'sobrada' ? 5 : persona === 'corta' ? 0 : 2,
              isWarmup: false,
              setType: 'normal',
              plannedRir: s.rir ?? null,
              plannedSets: e.sets.length,
              plannedWeightKg: s.weightKg,
              plannedReps: s.reps,
              deload: s.deload ?? false,
              week,
            });
          });
        }
      }
      const suggestions = reviewWeek(
        input({
          goal,
          answers: persona === 'corta'
            ? answers({ recovery: 'poor', sleep: 'poor' })
            : answers(),
          data: data({
            week,
            weeksTotal: 12,
            trends: buildTrends({
              exercises: [
                { slug: 'squat', name: 'Sentadilla' },
                { slug: 'leg-curl', name: 'Curl' },
              ],
              sets,
            }),
          }),
          nextWeek: [
            exercise('squat', { lift: 'squat', directGroups: ['cuádriceps'] }),
            exercise('leg-curl', { directGroups: ['isquiotibiales'] }),
          ],
          trainingMax: { squat: max },
          lastAdjusted,
        }),
      );
      const before = max;
      for (const s of suggestions) {
        if (s.kind === 'max') {
          max = s.toKg;
          lastAdjusted[s.lift] = week;
        }
        if (s.kind === 'load') lastAdjusted[s.slug] = week;
      }
      accepted.push(...suggestions);
      const future = applySuggestions(
        days.filter((d) => d.week > week),
        suggestions,
        {
          trainingMaxBefore: { squat: before },
          trainingMaxAfter: { squat: max },
          roundTo: 2.5,
          directGroups: { squat: ['cuádriceps'], 'leg-curl': ['isquiotibiales'] },
        },
      );
      days = [...days.filter((d) => d.week <= week), ...future];
      maxes.push(max);
    }
    return { days, maxes, accepted };
  }

  const raised = (s: Suggestion) =>
    (s.kind === 'max' && s.toKg > s.fromKg) ||
    (s.kind === 'load' && s.percent > 0);

  for (const goal of ['powerlifting', 'hypertrophy'] as const) {
    for (const persona of ['exacta', 'sobrada', 'corta'] as const) {
      test(`${goal}, ${persona}`, () => {
        const { days, maxes, accepted } = simulate(persona, goal);
        if (persona !== 'sobrada') {
          expect(accepted.filter(raised)).toEqual([]);
          expect(Math.max(...maxes)).toBe(100);
        } else {
          expect(accepted.some(raised)).toBe(true);
        }
        for (let week = 1; week < maxes.length; week++) {
          expect(maxes[week]).toBeLessThanOrEqual(maxes[week - 1] * 1.025 + 1e-9);
          expect(maxes[week]).toBeLessThanOrEqual(maxes[Math.max(0, week - 3)] * 1.05 + 1e-9);
        }
        for (const day of days) {
          for (const e of day.exercises) {
            expect((e.notes ?? '').split(LOAD_NOTE_PREFIX).length).toBeLessThanOrEqual(2);
            expect((e.notes ?? '').split('mismo peso').length).toBeLessThanOrEqual(2);
            // Una sola descarga por día: nunca menos de la mitad de las series.
            expect(e.sets.length).toBeGreaterThanOrEqual(2);
            for (const s of e.sets) {
              if (s.weightKg !== null && persona === 'corta') {
                expect(s.weightKg).toBeLessThanOrEqual(80);
                expect(s.weightKg).toBeGreaterThanOrEqual(60);
              }
              if (s.deload) expect(s.reps).toBeGreaterThanOrEqual(5);
            }
          }
        }
      });
    }
  }
});

test('descarga y bajar carga juntas: el ajuste espera a la semana normal', () => {
  const day = (week: number) => ({
    week,
    day: 1,
    exercises: [
      {
        slug: 'press',
        name: 'Press',
        restS: 120,
        sets: [{ reps: 8, repsMax: 12, weightKg: null, pct: null, rir: 2 }],
      },
    ],
  });
  const why = { title: '', text: '', evidence: [] };
  const out = applySuggestions(
    [day(2), day(3)],
    [
      { id: 'load:press', kind: 'load', slug: 'press', percent: -5, title: '', reason: why },
      { id: 'deload', kind: 'deload', title: '', reason: why },
    ],
    { trainingMaxBefore: {}, trainingMaxAfter: {}, roundTo: 2.5 },
  );
  expect(out[0].exercises[0].notes).toBe('Usa el mismo peso de la semana pasada.');
  expect(out[1].exercises[0].notes).toContain('~5 % menos');
});
