/**
 * Pruebas con casos inventados (fast-check): reglas que deben
 * cumplirse con cualquier entrada, no solo con los ejemplos.
 */
import 'fake-indexeddb/auto';
import * as fc from 'fast-check';
import { describe, expect, test } from 'vitest';
import { BAR_KG, DEFAULT_PLATES_KG, platesFor } from '../lib/calculators/calculators';
import { db } from '../lib/db/dexie';
import { MUSCLE_GROUPS } from '../lib/exercises/muscles';
import { parseStrongCsv } from '../lib/import/strong';
import { applySuggestions } from '../lib/planner/apply';
import { buildPlan } from '../lib/planner/plan';
import { alternativesFor, findExercise, liftOf, POOL } from '../lib/planner/pool';
import { reviewWeek, type ReviewInput } from '../lib/planner/review';
import type { TrendSession } from '../lib/planner/trends';
import type { PlannerAnswers, Suggestion, WeeklyAnswers } from '../lib/planner/types';
import { prefillSet, type PrefillInput } from '../lib/sessions/planned';
import { suggestNext } from '../lib/sessions/suggest';
import { addDays } from '../lib/stats/calendar';
import {
  drainQueue,
  isEmptyChange,
  pendingCount,
  pushChanges,
  saveSetOffline,
  type SyncChange,
  type SyncRemoteClient,
} from '../lib/sync/queue';
import { rollingMean7, weeklyMean } from '../lib/weight/weight';
import { fakeDb } from './fake-db';

const USER = '11111111-1111-4111-8111-111111111111';
const SESSION = '44444444-4444-4444-8444-444444444444';
const EXERCISE = '00000000-0000-4000-8000-000000000000';
const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const sum = (values: number[]) => values.reduce((a, b) => a + b, 0);
const oneOf = <T,>(values: readonly T[]) => fc.constantFrom(...values);

describe('media de 7 días', () => {
  /** Pesajes en días salteados, como en la vida real. */
  const points = fc
    .uniqueArray(
      fc.record({
        day: fc.integer({ min: 0, max: 25 }),
        weightKg: fc.integer({ min: 600, max: 1200 }).map((n) => n / 10),
      }),
      { selector: (p) => p.day, minLength: 1, maxLength: 15 },
    )
    .map((list) =>
      list.map((p) => ({ ...p, logDate: addDays('2026-01-01', p.day) })),
    );
  const windowOf = (all: Array<{ day: number; weightKg: number }>, day: number) =>
    all.filter((p) => p.day <= day && p.day >= day - 6).map((p) => p.weightKg);
  const dayOf = (logDate: string) =>
    (Date.parse(logDate) - Date.parse('2026-01-01')) / 86_400_000;

  test('queda entre el mínimo y el máximo de la ventana', async () => {
    await fc.assert(
      fc.property(points, async (list) => {
        for (const point of rollingMean7(list)) {
          const window = windowOf(list, dayOf(point.logDate));
          expect(point.mean7).toBeGreaterThanOrEqual(Math.min(...window) - 0.01);
          expect(point.mean7).toBeLessThanOrEqual(Math.max(...window) + 0.01);
        }
      }),
      { numRuns: 200 },
    );
  });

  test('no mira más atrás de 6 días', async () => {
    await fc.assert(
      fc.property(points, async (list) => {
        for (const point of rollingMean7(list)) {
          const window = windowOf(list, dayOf(point.logDate));
          expect(point.mean7).toBeCloseTo(weeklyMean(window)!, 1);
        }
      }),
      { numRuns: 200 },
    );
  });
});

describe('discos', () => {
  test('suman lo pedido si el total es múltiplo de 2.5 kg', async () => {
    const total = fc.integer({ min: 8, max: 200 }).map((n) => n * 2.5);
    await fc.assert(
      fc.property(total, async (kg) => {
        const side = platesFor(kg, DEFAULT_PLATES_KG, BAR_KG);
        expect(BAR_KG + 2 * sum(side)).toBeCloseTo(kg, 5);
      }),
      { numRuns: 300 },
    );
  });

  test('nunca se pasan de lo pedido, con cualquier juego de discos', async () => {
    const total = fc.integer({ min: 0, max: 50_000 }).map((n) => n / 100);
    const available = fc.subarray(DEFAULT_PLATES_KG);
    await fc.assert(
      fc.property(total, available, async (kg, plates) => {
        const side = platesFor(kg, plates, BAR_KG);
        expect(2 * sum(side)).toBeLessThanOrEqual(Math.max(0, kg - BAR_KG) + 0.01);
      }),
      { numRuns: 300 },
    );
  });
});

describe('peso sugerido', () => {
  const previous = fc.array(
    fc.record({
      weightKg: fc.integer({ min: 1, max: 40 }).map((n) => n * 2.5),
      reps: fc.integer({ min: 1, max: 30 }),
      rir: fc.option(fc.integer({ min: 0, max: 5 })),
    }),
    { minLength: 1, maxLength: 5 },
  );
  const range = fc
    .tuple(fc.integer({ min: 1, max: 20 }), fc.integer({ min: 0, max: 8 }))
    .map(([repMin, extra]) => ({ repMin, repMax: repMin + extra, rir: 2 }));
  const equipment = oneOf([['barra'], ['mancuernas'], ['polea'], []]);

  /** Peso de trabajo de la vez anterior y las reps de su peor serie. */
  const lastWork = (sets: Array<{ weightKg: number; reps: number }>) => {
    const top = Math.max(...sets.map((s) => s.weightKg));
    const reps = sets.filter((s) => s.weightKg === top).map((s) => s.reps);
    return { top, fewest: Math.min(...reps) };
  };

  test('nunca sube si no cumplió el mínimo de repeticiones', async () => {
    await fc.assert(
      fc.property(previous, range, equipment, async (sets, target, gear) => {
        const { top, fewest } = lastWork(sets);
        fc.pre(fewest < target.repMin);
        const next = suggestNext({ previous: sets, target, equipment: gear })!;
        expect(next.weightKg).toBeLessThanOrEqual(top);
      }),
      { numRuns: 300 },
    );
  });

  /**
   * Persona inventada con fuerza fija: a más peso, menos reps (Brzycki). Para
   * en el tope del rango o cuando le quedan `kept` en reserva.
   */
  function train(maxKg: number, weightKg: number, repMax: number, kept: number) {
    const possible = Math.floor(37 - (36 * weightKg) / maxKg);
    const reps = Math.max(1, Math.min(repMax, possible - kept));
    return { possible, set: { weightKg, reps, rir: Math.max(0, possible - reps) } };
  }

  test('si sugiere un salto de más del 10 %, la persona podría con casi el mínimo', async () => {
    let raised = 0;
    await fc.assert(
      fc.property(
        fc.integer({ min: 6, max: 400 }).map((n) => n / 2),
        fc.double({ min: 0.3, max: 0.97, noNaN: true }),
        range,
        fc.integer({ min: 0, max: 4 }),
        oneOf([['barra'], ['mancuernas'], ['polea']]),
        oneOf(['Press de banca', 'Sentadilla trasera']),
        async (maxKg, effort, target, kept, gear, name) => {
          const weightKg = Math.max(1, Math.floor((maxKg * effort) / 2.5)) * 2.5;
          const { set } = train(maxKg, weightKg, target.repMax, kept);
          const next = suggestNext({ previous: [set], target, equipment: gear, name })!;
          if (next.weightKg <= weightKg * 1.1 + 0.001) return;
          raised += 1;
          const { possible } = train(maxKg, next.weightKg, target.repMax, kept);
          expect(possible).toBeGreaterThanOrEqual(Math.floor(target.repMin * 0.9));
        },
      ),
      { numRuns: 300 },
    );
    expect(raised).toBeGreaterThan(20);
  });

  test('no deja a nadie atorado en un peso que no puede si hay uno más ligero que sí', async () => {
    let stuck = 0;
    await fc.assert(
      fc.property(
        fc.integer({ min: 6, max: 400 }).map((n) => n / 2),
        fc.double({ min: 0.5, max: 0.97, noNaN: true }),
        range,
        fc.integer({ min: 0, max: 2 }),
        oneOf([['barra'], ['mancuernas']]),
        async (maxKg, effort, target, kept, gear) => {
          let weightKg = Math.max(1, Math.floor((maxKg * effort) / 2.5)) * 2.5;
          const seen: number[] = [];
          for (let session = 0; session < 30; session += 1) {
            seen.push(weightKg);
            const { set } = train(maxKg, weightKg, target.repMax, kept);
            weightKg = suggestNext({ previous: [set], target, equipment: gear })!.weightKg;
          }
          const same = seen.slice(-5).every((w) => w === weightKg);
          const now = train(maxKg, weightKg, target.repMax, kept);
          // Por poco («faltó una») sí se repite: ahí se progresa.
          if (!same || now.set.reps >= target.repMin * 0.9) return;
          stuck += 1;
          const step = gear.includes('mancuernas') && weightKg <= 10 ? 1 : 2.5;
          const lighter = Math.ceil(weightKg / step - 1) * step;
          if (lighter <= 0) return;
          const easier = train(maxKg, lighter, target.repMax, kept).possible;
          expect(easier - target.rir).toBeGreaterThan(target.repMax);
        },
      ),
      { numRuns: 300 },
    );
    // Si nadie se queda, la prueba no vería nada.
    expect(stuck).toBeGreaterThan(0);
  });
});

describe('progresar aceptando lo sugerido', () => {
  /** Hace la sesión completa: en cada serie, lo que la app propone o lo que pueda. */
  function session(
    maxKg: number,
    input: Omit<PrefillInput, 'today' | 'previous'>,
    previous: PrefillInput['previous'],
    count: number,
    startKg: number,
    logRir: boolean,
  ): PrefillInput['previous'] {
    const today: PrefillInput['today'] = [];
    const done: PrefillInput['previous'] = [];
    for (let i = 0; i < count; i += 1) {
      const next = prefillSet({ ...input, today, previous });
      const weightKg = next.weightKg ?? startKg;
      const possible = Math.max(1, Math.floor(37 - (36 * weightKg) / maxKg));
      const reps = Math.min(next.reps ?? 1, possible);
      today.push({ weight_kg: weightKg, reps, is_warmup: false, side: 'both' });
      done.push({ weightKg, reps, rir: logRir ? Math.min(10, possible - reps) : null });
    }
    return done;
  }

  test('con fuerza que mejora poco a poco, el peso acaba subiendo', async () => {
    await fc.assert(
      fc.property(
        fc.integer({ min: 4, max: 40 }).map((n) => n * 2.5),
        fc.integer({ min: 3, max: 15 }),
        fc.integer({ min: 0, max: 5 }),
        fc.integer({ min: 2, max: 5 }),
        fc.boolean(),
        fc.boolean(),
        async (startKg, repMin, extra, count, inProgram, logRir) => {
          const repMax = repMin + extra;
          const input = {
            planned: inProgram
              ? Array.from({ length: count }, () => ({
                  reps: repMin,
                  ...(extra > 0 && { repsMax: repMax }),
                  weightKg: null,
                  rir: 2,
                }))
              : [],
            target: { repMin, repMax, rir: 2 },
            lastSet: null,
            equipment: ['barra'],
            name: 'Remo con barra',
            bodyweight: false,
          };
          // Empieza con un peso que levanta dos veces más de lo pedido.
          let maxKg = (36 * startKg) / (37 - (repMin + 2));
          let previous: PrefillInput['previous'] = [];
          for (let n = 0; n < 70; n += 1) {
            previous = session(maxKg, input, previous, count, startKg, logRir);
            maxKg *= 1.005;
          }
          expect(Math.max(...previous.map((s) => s.weightKg))).toBeGreaterThan(startKg);
        },
      ),
      { numRuns: 200 },
    );
  });
});

describe('CSV de Strong', () => {
  const HEADER = 'Date,Workout Name,Exercise Name,Set Order,Weight,Reps,Notes';
  const EXERCISES = [{ id: 'x', name: 'Sentadilla' }];
  const quote = (text: string) => `"${text.replace(/"/g, '""')}"`;
  const line = (i: number, notes: string, date: string, exercise: string) =>
    [date, 'Día A', exercise, i + 1, 100, 5, notes].join(',');
  const note = fc.oneof(
    fc.string({ unit: 'grapheme', maxLength: 20 }),
    oneOf(['rodilla, bien', 'dijo "sube"', 'línea 1\nlínea 2', 'a\r\n"b",c']),
  );

  test('cada fila acaba importada o explicada', async () => {
    const row = fc.record({
      note,
      date: oneOf(['2026-12-01 18:00:00', '01/12/2026']),
      exercise: oneOf(['Sentadilla', 'Ejercicio raro']),
    });
    await fc.assert(
      fc.property(fc.array(row, { minLength: 1, maxLength: 8 }), async (rows) => {
        const csv = [
          HEADER,
          ...rows.map((r, i) => line(i, quote(r.note), r.date, r.exercise)),
        ].join('\n');
        const parsed = parseStrongCsv(csv, EXERCISES, 'kg');
        const imported = sum(parsed.sessions.map((s) => s.sets.length));
        expect(parsed.totalRows).toBe(rows.length);
        expect(imported + parsed.unmatched.length).toBe(rows.length);
      }),
      { numRuns: 200 },
    );
  });

  test('las notas vuelven igual, también con saltos de línea', async () => {
    const eol = oneOf(['\n', '\r\n', '\r']);
    await fc.assert(
      fc.property(
        fc.array(note, { minLength: 1, maxLength: 8 }),
        eol,
        async (notes, end) => {
          const csv = [
            HEADER,
            ...notes.map((n, i) => line(i, quote(n), '2026-12-01', 'Sentadilla')),
          ].join(end);
          const parsed = parseStrongCsv(csv, EXERCISES, 'kg');
          const back = parsed.sessions.flatMap((s) => s.sets.map((x) => x.notes));
          expect(back).toEqual(notes.map((n) => n.trim()));
        },
      ),
      { numRuns: 200 },
    );
  });

  test('una comilla sin cerrar no pierde ninguna fila', async () => {
    const notes = fc.array(
      oneOf(['bien', '"sin cerrar', 'Curl 21"s', '"ok"', 'banda 1"', '"', '"a",b']),
      { minLength: 1, maxLength: 8 },
    );
    await fc.assert(
      fc.property(notes, async (list) => {
        const csv = [
          HEADER,
          ...list.map((n, i) => line(i, n, '2026-12-01', 'Sentadilla')),
        ].join('\n');
        const parsed = parseStrongCsv(csv, EXERCISES, 'kg');
        expect(sum(parsed.sessions.map((s) => s.sets.length))).toBe(list.length);
      }),
      { numRuns: 200 },
    );
  });
});

describe('cola sin conexión', () => {
  type Fault = 'ok' | 'before' | 'after';
  type Query = { insert: (rows: unknown) => unknown };
  type Insert = { single: () => Promise<unknown> };

  /** Servidor que a veces falla antes de guardar o pierde la respuesta. */
  function flaky(client: SyncRemoteClient, faults: Fault[]): SyncRemoteClient {
    const real = client as unknown as { from: (t: string) => Query };
    const from = (table: string) => {
      const query = real.from(table);
      const insert = query.insert;
      query.insert = (rows) => {
        const fault = faults.shift() ?? 'ok';
        const pending = insert(rows);
        if (fault === 'ok') return pending;
        const failed = {
          select: () => failed,
          single: async () => {
            if (fault === 'after') await (pending as Insert).single();
            return { data: null, error: { message: 'network' } };
          },
        };
        return failed;
      };
      return query;
    };
    return { ...client, from } as unknown as SyncRemoteClient;
  }

  test('con fallas de red al azar, cada serie queda una sola vez', async () => {
    const save = fc.record({
      type: fc.constant('save' as const),
      weightKg: fc.integer({ min: 1, max: 120 }).map((n) => n * 2.5),
      reps: fc.integer({ min: 1, max: 20 }),
    });
    const push = fc.record({
      type: fc.constant('push' as const),
      faults: fc.array(oneOf<Fault>(['ok', 'before', 'after']), { maxLength: 5 }),
    });
    const steps = fc.array(fc.oneof({ weight: 3, arbitrary: save }, { weight: 2, arbitrary: push }), {
      minLength: 1,
      maxLength: 10,
    });
    await fc.assert(
      fc.property(steps, async (list) => {
        await Promise.all([db.sets.clear(), db.syncQueue.clear()]);
        const server = fakeDb({ sets: [] }, USER);
        const saved: string[] = [];
        for (const step of list) {
          if (step.type === 'push') {
            await drainQueue(flaky(server.client, [...step.faults]), USER);
            continue;
          }
          const clientId = uuid(saved.length + 1);
          await saveSetOffline({
            clientId,
            sessionId: SESSION,
            exerciseId: EXERCISE,
            setIndex: saved.length,
            weightKg: step.weightKg,
            reps: step.reps,
          });
          saved.push(`${clientId} ${step.weightKg}x${step.reps}`);
        }
        await drainQueue(server.client, USER);
        const stored = server.tables.sets.map(
          (r) => `${r.client_id} ${r.weight_kg}x${r.reps}`,
        );
        expect(stored.sort()).toEqual(saved.sort());
        expect(await pendingCount()).toBe(0);
      }),
      { numRuns: 100 },
    );
  });

  test('un cambio vacío nunca pisa lo guardado', async () => {
    const change = fc
      .record({
        id: fc.integer({ min: 1, max: 3 }),
        weightKg: oneOf([0, 20, 62.5, Number.NaN]),
        reps: oneOf([0, 5, 8]),
        minute: fc.integer({ min: 0, max: 5 }),
        bodyweight: fc.boolean(),
      })
      .map(
        (c): SyncChange => ({
          entity: 'sets',
          clientId: uuid(c.id),
          operation: 'create',
          payload: {
            sessionId: SESSION,
            exerciseId: EXERCISE,
            setIndex: 0,
            side: 'both',
            weightKg: c.weightKg,
            reps: c.reps,
            rir: null,
            isWarmup: false,
            bodyweight: c.bodyweight,
          },
          updatedAt: `2027-01-01T00:0${c.minute}:00.000Z`,
        }),
      );
    await fc.assert(
      fc.property(fc.array(change, { minLength: 1, maxLength: 10 }), async (changes) => {
        const server = fakeDb({ sets: [] }, USER);
        await pushChanges(server.client, USER, changes);
        const before = JSON.stringify(server.tables.sets);
        await pushChanges(server.client, USER, changes.filter(isEmptyChange));
        expect(JSON.stringify(server.tables.sets)).toBe(before);
        for (const row of server.tables.sets) {
          expect(Number(row.reps)).toBeGreaterThan(0);
        }
      }),
      { numRuns: 200 },
    );
  });
});

const planAnswers = fc
  .record({
    goal: oneOf(['hypertrophy', 'powerlifting'] as const),
    experience: oneOf(['new', 'early', 'intermediate', 'advanced'] as const),
    daysPerWeek: oneOf([2, 3, 4, 5, 6] as const),
    minutes: oneOf([30, 45, 60, 75, 90] as const),
    equipment: oneOf(['gym', 'home-barbell'] as const),
    age: oneOf(['18-39', '40-59', '60-plus'] as const),
    recovery: oneOf(['good', 'fair', 'poor'] as const),
    priorities: fc.uniqueArray(oneOf(MUSCLE_GROUPS), { maxLength: 3 }),
    reps: oneOf(['mixed', 'low', 'high'] as const),
    supersets: fc.boolean(),
    phase: oneOf(['maintenance', 'surplus', 'deficit'] as const),
    squat: fc.integer({ min: 40, max: 350 }),
    bench: fc.integer({ min: 30, max: 250 }),
    deadlift: fc.integer({ min: 50, max: 380 }),
  })
  .map(({ squat, bench, deadlift, ...answers }) => {
    const powerlifting = {
      maxes: { squat, 'bench-press': bench, deadlift },
      focus: null,
      stickingPoint: null,
      deadliftStyle: 'conventional',
      meetDate: null,
    };
    return {
      ...answers,
      currentVolume: null,
      soreAreas: [],
      excluded: [],
      unavailable: [],
      missingStations: [],
      favorites: [],
      weekdays: [],
      split: 'auto',
      method: 'auto',
      tools: 'mixed',
      otherSport: 'none',
      volumePreference: 'normal',
      ...(answers.goal === 'powerlifting' && { powerlifting }),
    } as PlannerAnswers;
  });

const weeklyAnswers: fc.Arbitrary<WeeklyAnswers> = fc.record({
  recovery: oneOf(['good', 'fair', 'poor'] as const),
  sleep: oneOf(['good', 'fair', 'poor'] as const),
  stress: oneOf(['low', 'medium', 'high'] as const),
  motivation: oneOf(['low', 'medium', 'high'] as const),
  stillSore: fc.uniqueArray(oneOf(MUSCLE_GROUPS), { maxLength: 4 }),
  pain: fc.uniqueArray(
    fc.record({
      area: oneOf(['shoulder', 'elbow', 'wrist', 'lower-back', 'hip', 'knee'] as const),
      level: fc.integer({ min: 0, max: 10 }),
    }),
    { selector: (p) => p.area, maxLength: 3 },
  ),
  timeOk: fc.boolean(),
});
/** Semana tranquila: sin ella casi nunca hay nada que subir. */
const calmAnswers = weeklyAnswers.map(
  (a): WeeklyAnswers => ({
    ...a,
    recovery: 'good',
    sleep: 'good',
    stress: 'low',
    motivation: 'high',
    stillSore: [],
    pain: a.pain.slice(0, 1),
  }),
);

/** Sesión cualquiera, o una en la que se cumplió todo y sobró. */
function trendSession(week: number): fc.Arbitrary<TrendSession> {
  const any = fc
    .record({
      estimatedMax: fc.option(fc.integer({ min: 20, max: 300 })),
      reps: fc.integer({ min: 1, max: 15 }),
      rirGap: fc.option(fc.integer({ min: -8, max: 8 }).map((n) => n / 2)),
      completedSets: fc.integer({ min: 1, max: 6 }),
      plannedSets: fc.integer({ min: 1, max: 6 }),
      repsShort: fc.boolean(),
      lighter: fc.boolean(),
      kgShort: fc.integer({ min: 1, max: 30 }),
    })
    .map((s) => ({ ...s, kgShort: s.lighter ? s.kgShort : 0, week }));
  const spare = fc
    .record({
      estimatedMax: fc.integer({ min: 40, max: 300 }),
      gap: fc.integer({ min: 3, max: 8 }),
      sets: fc.integer({ min: 2, max: 5 }),
    })
    .map(({ estimatedMax, gap, sets }) => ({
      estimatedMax,
      reps: 8,
      rirGap: gap / 2,
      completedSets: sets,
      plannedSets: sets,
      repsShort: false,
      lighter: false,
      kgShort: 0,
      week,
    }));
  return fc.oneof({ weight: 1, arbitrary: any }, { weight: 4, arbitrary: spare });
}

/** Una rutina generada y lo que la persona reporta al cerrar la semana. */
const weekCase = fc
  .record({
    plan: planAnswers,
    answers: fc.oneof(weeklyAnswers, calmAnswers),
    previous: fc.option(weeklyAnswers),
    sessions: fc.array(fc.tuple(trendSession(1), trendSession(2), trendSession(3)), {
      minLength: 8,
      maxLength: 8,
    }),
    weeksSinceDeload: fc.integer({ min: 0, max: 5 }),
  })
  .map(({ plan, answers, previous, sessions, weeksSinceDeload }) => {
    const built = buildPlan(plan, { startDate: '2026-12-28', roundTo: 2.5 });
    const nextDays = built.days.filter((d) => d.week === 4);
    const slugs = [...new Set(nextDays.flatMap((d) => d.exercises.map((e) => e.slug)))];
    const nextWeek = slugs.map((slug) => {
      const exercise = findExercise(slug)!;
      const lift = liftOf(slug);
      return {
        slug,
        name: exercise.name,
        ...(lift && { lift }),
        directGroups: exercise.direct,
        loads: exercise.loads,
        alternatives: alternativesFor(slug, plan),
      };
    });
    const input: ReviewInput = {
      goal: plan.goal,
      answers,
      plan,
      nextWeek,
      trainingMax: plan.powerlifting?.maxes ?? {},
      roundTo: 2.5,
      today: '2027-01-18',
      lastAdjusted: {},
      data: {
        week: 3,
        weeksTotal: built.summary.weeks,
        doneDays: plan.daysPerWeek,
        plannedDays: plan.daysPerWeek,
        weeksSinceDeload,
        previous,
        trends: slugs.map((slug, i) => ({
          slug,
          name: slug,
          sessions: sessions[i % sessions.length],
        })),
      },
    };
    return { built, input };
  });

const raises = (s: Suggestion) =>
  (s.kind === 'load' && s.percent > 0) ||
  (s.kind === 'max' && s.toKg > s.fromKg) ||
  (s.kind === 'sets' && s.delta > 0);

describe('revisión semanal', () => {
  test('nunca sube lo que duele', async () => {
    await fc.assert(
      fc.property(weekCase, async ({ input }) => {
        const sore = input.answers.pain.filter((p) => p.level >= 3).map((p) => p.area);
        for (const s of reviewWeek(input).filter(raises)) {
          const touched = input.nextWeek.filter(
            (e) =>
              (s.kind === 'load' && e.slug === s.slug) ||
              (s.kind === 'max' && e.lift === s.lift),
          );
          for (const e of touched) {
            expect(e.loads.filter((area) => sore.includes(area))).toEqual([]);
          }
        }
      }),
      { numRuns: 150 },
    );
  });

  test('nunca junta una descarga con una subida', async () => {
    await fc.assert(
      fc.property(weekCase, async ({ input }) => {
        const out = reviewWeek(input);
        if (out.some((s) => s.kind === 'deload')) {
          expect(out.filter(raises)).toEqual([]);
        }
      }),
      { numRuns: 150 },
    );
  });

  test('no repite ids', async () => {
    await fc.assert(
      fc.property(weekCase, async ({ input }) => {
        const ids = reviewWeek(input).map((s) => s.id);
        expect(new Set(ids).size).toBe(ids.length);
      }),
      { numRuns: 100 },
    );
  });
});

describe('cambios aplicados a la rutina', () => {
  /** Acepta al azar algunas sugerencias y las aplica. */
  const applied = fc
    .tuple(weekCase, fc.array(fc.boolean(), { minLength: 12, maxLength: 12 }))
    .map(([{ built, input }, picks]) => {
      const days = built.days.filter((d) => d.week > 3);
      const accepted = reviewWeek(input).filter((_, i) => picks[i]);
      const maxAfter: Record<string, number> = { ...input.trainingMax };
      for (const s of accepted) if (s.kind === 'max') maxAfter[s.lift] = s.toKg;
      const original = JSON.stringify(days);
      const out = applySuggestions(days, accepted, {
        trainingMaxBefore: input.trainingMax,
        trainingMaxAfter: maxAfter,
        roundTo: 2.5,
        directGroups: Object.fromEntries(POOL.map((e) => [e.slug, e.direct])),
      });
      return { days, original, out };
    });

  test('no altera lo que recibe', async () => {
    await fc.assert(
      fc.property(applied, async ({ days, original }) => {
        expect(JSON.stringify(days)).toBe(original);
      }),
      { numRuns: 100 },
    );
  });

  test('no repite ejercicios en un mismo día', async () => {
    await fc.assert(
      fc.property(applied, async ({ out }) => {
        for (const day of out) {
          const slugs = day.exercises.map((e) => e.slug);
          expect(new Set(slugs).size).toBe(slugs.length);
        }
      }),
      { numRuns: 100 },
    );
  });

  test('deja pesos positivos y múltiplos de 0.25', async () => {
    await fc.assert(
      fc.property(applied, async ({ out }) => {
        const weights = out
          .flatMap((d) => d.exercises.flatMap((e) => e.sets.map((s) => s.weightKg)))
          .filter((kg): kg is number => kg !== null);
        for (const kg of weights) {
          expect(kg).toBeGreaterThan(0);
          expect((kg * 4) % 1).toBe(0);
        }
      }),
      { numRuns: 100 },
    );
  });
});
