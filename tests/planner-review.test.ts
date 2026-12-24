/** Revisiones periódicas: tendencias, sugerencias y su aplicación. */
import { describe, expect, test } from 'vitest';
import { applySuggestions, type PlanDay } from '../lib/planner/apply';
import {
  reviewWeek,
  sessionFeedbackHint,
  type NextExercise,
  type ReviewInput,
} from '../lib/planner/review';
import { buildTrends, type TrendSet } from '../lib/planner/trends';
import type {
  ExerciseTrend,
  PlannerAnswers,
  Suggestion,
  WeeklyAnswers,
  WeeklyData,
} from '../lib/planner/types';

type Session = ExerciseTrend['sessions'][number];

const session = (over: Partial<Session> = {}): Session => ({
  estimatedMax: 100,
  reps: 8,
  rirGap: 0,
  completedSets: 4,
  plannedSets: 4,
  ...over,
});

const trend = (slug: string, ...sessions: Partial<Session>[]): ExerciseTrend => ({
  slug,
  name: slug,
  sessions: sessions.map(session),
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
  stress: 'low',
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
    expect(result.sessions).toEqual([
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
    expect(ids(result)).toEqual(['keep']);
    expect(result[0].reason.text).toContain('Sin alternativa');
  });

  test('con dolor no sube la carga del ejercicio', () => {
    const result = review({
      nextWeek: [exercise('press', { loads: ['shoulder'] })],
      answers: answers({ pain: [{ area: 'shoulder', level: 3 }] }),
      data: data({ trends: [trend('press', { rirGap: 3 }, { rirGap: 3 })] }),
    });
    expect(ids(result)).toEqual(['keep']);
  });

  test('nunca más de 6 y la consulta va primero', () => {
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
    expect(result).toHaveLength(6);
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
    expect(result[0].reason.evidence).toEqual(['coleman-2024', 'deload-2026']);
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

describe('máximos en powerlifting', () => {
  const max = (
    sessions: Partial<Session>[],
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
    expect(noted.exercises[1].notes).toBe('Prueba con ~5 % menos.');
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
    expect(next.exercises[0].sets[0]).toMatchObject({ weightKg: 80, rir: 4 });
    expect(later).toEqual(days[1]);
    const [second] = apply([{ ...base, kind: 'deload' }], { secondDeload: true });
    expect(second.exercises[0].sets[0].weightKg).toBe(72.5);
  });
});
