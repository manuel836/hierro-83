/** Metas con fecha: cómo va cada una, cuántos lo lograron y qué cuenta como fuerza. */
import { readFileSync } from 'node:fs';
import * as fc from 'fast-check';
import { afterEach, describe, expect, test, vi } from 'vitest';
import data from '../data/ritmo.json';
import type { DbClient } from '../lib/db/client';
import { chanceOf, proposeKg } from '../lib/goals/chance';
import { forToday, viewGoal } from '../lib/goals/progress';
import { briefGoals, deleteGoal, getGoals, saveGoal } from '../lib/goals/store';
import { goalText, longDate, outlook, remaining, timeLeft } from '../lib/goals/text';
import { LIFTS, type Goal } from '../lib/goals/types';
import { addDays, daysBetween } from '../lib/stats/calendar';
import { buildPlan } from '../lib/planner/plan';
import { PROGRAMS } from '../lib/programs/catalog';
import { reserveOf } from '../lib/stats/lifts';
import { LIFT_SLUGS, liftTrend, type LiftSet } from '../lib/stats/powerlifting';
import { goalSchema } from '../lib/validation/goals';
import { fakeDb } from './fake-db';

const USER = '11111111-1111-4111-8111-111111111111';
const OTHER = '22222222-2222-4222-8222-222222222222';
const SET_ON = '2027-01-01';
/** 100 días después. */
const DUE = '2027-04-11';
const goal = (over: Partial<Goal> = {}): Goal => ({ lift: 'squat', targetKg: 180, dueOn: DUE, setOn: SET_ON, ...over });
const did = (date: string, weightKg: number, reps = 1, over: Partial<LiftSet> = {}): LiftSet => ({ lift: 'squat', date, weightKg, reps, rir: null, ...over });
/** Cada semana algo ligero de 12: no da un máximo, pero no hay pausa. */
const KEEP = Array.from({ length: 52 }, (_, i) => did(addDays('2026-10-25', i * 7), 60, 12));
/** Partió de 170. */
const START = did('2026-12-20', 170);
/** Día 50: a la mitad del camino tocan 175. */
const HALF = '2027-02-20';
const view = (sets: LiftSet[], today = HALF, over: Partial<Goal> = {}) => viewGoal(goal(over), [...KEEP, ...sets], today);

afterEach(() => vi.useRealTimers());

describe('cómo va', () => {
  /** Casi al límite: con esta sí se sabe lo más que da. */
  const HARD = { rir: 0 };

  test('a tiempo si ya mostró lo que tocaba, hasta 2 % abajo; más abajo, nadie sabe todavía', () => {
    expect(view([START, did('2027-02-10', 172)])).toMatchObject({
      state: 'ontrack', nowKg: 172, start: { date: SET_ON, kg: 170 }, expectedKg: 175,
    });
    expect(view([START, did('2027-02-10', 178)]).state).toBe('ontrack');
    // 2.3 % abajo: cabe en el margen de error.
    expect(view([START, did('2027-02-10', 171)])).toMatchObject({ state: 'unproven', doubt: 'near', nowKg: 171 });
    // Series lejos del límite dicen lo menos que da, no lo más: no se le llama atraso.
    expect(view([START, did('2027-02-10', 120, 3, { rir: 4 })])).toMatchObject({ state: 'unproven', doubt: 'easy', nowKg: 170 });
  });

  test('abajo del camino solo si una serie casi al límite lo muestra, más de lo que cambia un día', () => {
    // 150 con 1 en reserva, y otra por si acaso: a lo más 158.8, y ese día tocaban 174.
    expect(view([START, did('2027-02-10', 150, 1, { rir: 1 })])).toMatchObject({ state: 'behind', nowKg: 154.3 });
    // Con 155 daba hasta 164: cabe entre los 2 de margen y los 4 que cambia un máximo de un día a otro.
    expect(view([START, did('2027-02-10', 155, 1, { rir: 1 })]).state).toBe('unproven');
    // 170 al fallo: 3 % abajo. Eso cambia un máximo de un día a otro.
    expect(view([START, did('2027-02-10', 170, 1, HARD)])).toMatchObject({ state: 'unproven', doubt: 'near' });
    // Ni la reserva que pedía el programa, ni 8 repeticiones, ni la cuarta serie, ni 2 en reserva lo prueban.
    for (const over of [{ rir: 0, assumed: true }, { rir: 0, nth: 3 }, { rir: 2 }, { rir: null }]) {
      expect(view([START, did('2027-02-10', 150, 1, over)])).toMatchObject({ state: 'unproven', doubt: 'easy' });
    }
    expect(view([START, did('2027-02-10', 125, 8, HARD)])).toMatchObject({ state: 'unproven', doubt: 'easy' });
  });

  test('la serie pesada que se le pide siempre resuelve la duda', () => {
    // Bien en enero, y desde entonces solo algo ligero: la meta pedía mucho y ya no se sabe.
    const steep = { targetKg: 210 };
    const sets = [START, did('2027-01-05', 170, 1, HARD), did('2027-02-10', 120, 5)];
    expect(view(sets, '2027-02-15', steep)).toMatchObject({ state: 'unproven', doubt: 'easy', nowKg: 170 });
    expect(view([...sets, did('2027-02-15', 170, 1, HARD)], '2027-02-15', steep)).toMatchObject({ state: 'behind', nowKg: 170 });
    expect(view([...sets, did('2027-02-15', 188, 1, HARD)], '2027-02-15', steep)).toMatchObject({ state: 'ontrack', nowKg: 188 });
  });

  /** Tres repeticiones al fallo cada semana, desde ese día. */
  const weekly = (from: number, kilos: number[]) => kilos.map((kg, i) => did(addDays(SET_ON, from + i * 7), kg, 3, HARD));
  const light = (from: number, weeks: number) => Array.from({ length: weeks }, (_, i) => did(addDays(SET_ON, from + i * 7), 120, 5, { rir: 4 }));

  test('una marca se cae cuando dos mediciones más nuevas dicen menos', () => {
    // Bajó cada semana, siempre al fallo.
    const falling = (day: number) => view([did('2026-12-20', 195), ...weekly(5, [190, 180, 172.5, 167.5, 165, 160])], addDays(SET_ON, day), { targetKg: 200 });
    expect(falling(6)).toMatchObject({ state: 'ready', nowKg: 201.2 });
    // Con una sola en contra sigue siendo su mejor marca, pero ya no se le manda a intentarla.
    expect(falling(20)).toMatchObject({ state: 'unproven', doubt: 'confirm', nowKg: 201.2 });
    expect(falling(27)).toMatchObject({ state: 'unproven', doubt: 'near', nowKg: 190.6 });
    for (const day of [41, 46]) expect(falling(day), `día ${day}`).toMatchObject({ state: 'behind', nowKg: 177.4 });

    // Una buena, dos malas seguidas y después solo ligero: nunca vuelve a estar a tiempo.
    const dip = [did('2026-12-20', 185), ...weekly(5, [190, 165, 160]), ...light(26, 12)];
    for (const day of [20, 40, 60, 100]) {
      expect(['ontrack', 'ready'], `día ${day}`).not.toContain(view(dip, addDays(SET_ON, day), { targetKg: 205, dueOn: '2027-06-30' }).state);
    }
  });

  test('una sola mala se perdona tres semanas, no más', () => {
    const sets = [START, did('2027-01-29', 172), did('2027-02-05', 150, 1, HARD), ...light(40, 10)];
    expect(view(sets, '2027-02-19')).toMatchObject({ state: 'ontrack', nowKg: 172 });
    expect(view(sets, '2027-02-20')).toMatchObject({ state: 'behind', nowKg: 154.3 });
    // Y cuando esa medición se hace vieja, tampoco vuelve la marca.
    expect(view(sets, '2027-03-25')).toMatchObject({ state: 'unproven', doubt: 'easy', nowKg: 154.3 });
  });

  test('para intentarla, la última medición no puede decir que no; lo que haga después sí cuenta', () => {
    const hurt = [START, did('2027-02-05', 170, 3, HARD), did('2027-02-08', 140, 1, HARD)];
    expect(view(hurt.slice(0, 2), '2027-02-09').state).toBe('ready');
    expect(view(hurt, '2027-02-09')).toMatchObject({ state: 'unproven', doubt: 'confirm', nowKg: 180 });
    expect(view([...hurt, did('2027-02-15', 165, 3, { rir: 2 })], '2027-02-16')).toMatchObject({ state: 'ready', nowKg: 185.6 });

    // 190 × 3 da para 200, pero lo que hizo después al límite no: ni con 8 repeticiones, ni con una sola.
    const since = (kg: number, reps: number, rir = 0) => view([did('2026-12-20', 195), ...weekly(5, [190]), ...[12, 19, 26, 33].map((day) => did(addDays(SET_ON, day), kg, reps, { rir }))], addDays(SET_ON, 40), { targetKg: 200 }).state;
    for (const [kg, reps, rir] of [[125, 8, 0], [140, 8, 0], [140, 6, 1], [190, 1, 0], [180, 3, 0]]) expect(since(kg, reps, rir), `${kg} × ${reps}, RIR ${rir}`).not.toBe('ready');
    // Con 10 repeticiones se estima peor: 8 % abajo no la contradice. Y lo ligero, tampoco.
    expect([since(138, 10), since(192.5, 1), since(140, 8, 3)]).toEqual(['ready', 'ready', 'ready']);
    // El mismo día, las de volumen van después de la pesada: no cuentan en su contra.
    expect(view([START, did('2027-02-10', 165, 3, { rir: 2 }), did('2027-02-10', 120, 8, HARD)]).state).toBe('ready');
  });

  test('lo que bajó antes de ponerla cuenta para saber de dónde parte', () => {
    // Del pico de hace casi un mes ya no queda: tres mediciones después, da 180.
    const sets = [did('2026-12-07', 190, 3, HARD), ...weekly(-18, [170, 162.5, 160]), ...light(3, 14)];
    const back = (day: number, targetKg: number) => view(sets, addDays(SET_ON, day), { targetKg, dueOn: '2027-07-01' });
    expect(back(0, 200)).toMatchObject({ state: 'ontrack', nowKg: 180, start: { kg: 180 } });
    for (const day of [5, 16, 60, 90]) for (const kg of [200, 205]) expect(back(day, kg).state, `día ${day}, ${kg}`).not.toBe('ready');
    expect(back(90, 205).state).toBe('unproven');
  });

  test('nunca va abajo por algo de antes de ponerla, ni de ese mismo día', () => {
    // Compitió con 200 hace diez semanas y ahora hace volumen: da 180, y de ahí parte.
    const sets = [did('2026-10-23', 200), did('2026-12-20', 155, 5, { rir: 1 }), did(SET_ON, 155, 5, { rir: 1 })];
    for (const day of [0, 1, 5]) {
      expect(view(sets, addDays(SET_ON, day), { targetKg: 210, dueOn: '2027-07-01' })).toMatchObject({ state: 'ontrack', nowKg: 180, start: { kg: 180 } });
    }
    // Una mala justo antes, perdonada al ponerla: cuando la buena se hace vieja, no se sabe.
    const hurt = [did('2026-12-22', 200), did('2026-12-27', 150, 1, HARD), ...light(3, 4)];
    expect(view(hurt, addDays(SET_ON, 12), { targetKg: 210, dueOn: '2027-07-01' })).toMatchObject({ state: 'unproven', start: { kg: 200 } });
  });

  test('solo el ejercicio de donde sale el camino puede decir que va abajo', () => {
    const conventional = { exercise: 'convencional' };
    const sets = [did('2026-12-20', 170, 1, conventional), did('2027-02-08', 130, 5, conventional)];
    const sumo = did('2027-02-10', 145, 1, { rir: 0, exercise: 'sumo' });
    expect(view([...sets, sumo])).toMatchObject({ state: 'unproven', doubt: 'easy' });
    expect(view([...sets, { ...sumo, exercise: 'convencional' }]).state).toBe('behind');
    // Pero si lo levanta en sumo, vale.
    expect(view([...sets, { ...sumo, weightKg: 176 }]).state).toBe('ontrack');
    // También si fue hace siete semanas y el convencional viene bajo.
    expect(view([...sets, { ...sumo, exercise: 'convencional' }, { ...sumo, weightKg: 176, date: '2027-01-04' }])).toMatchObject({ state: 'ontrack', nowKg: 176 });
    // Tampoco cuando su marca en convencional ya tiene más de cuatro meses.
    const old = [did('2026-10-01', 230, 1, conventional), ...[0, 1, 2, 3, 4].map((i) => did(addDays(SET_ON, i * 7), 160, 5, { rir: 1, exercise: 'sumo' }))];
    expect(viewGoal(goal({ targetKg: 240 }), [...KEEP, ...old], '2027-01-31')).toMatchObject({ state: 'unproven', doubt: 'easy', start: { kg: 230 } });
  });

  test('un pico cuenta mientras siga entrenando, y cuatro meses después ya no', () => {
    const sets = [did('2026-11-01', 200), did('2026-12-13', 190), did('2026-12-27', 192)];
    for (const day of [0, 2, 10, 40]) {
      expect(view(sets, addDays(SET_ON, day), { targetKg: 210 })).toMatchObject({ state: 'ontrack', nowKg: 200, start: { kg: 200 } });
    }
    // Un año haciendo solo algo ligero: ni «inténtala» ni «a tiempo» por aquel pico.
    const year = { dueOn: '2027-12-31' };
    const light = Array.from({ length: 48 }, (_, i) => did(addDays(SET_ON, i * 7), 120, 5, { rir: 4 }));
    for (const [peak, targetKg] of [[205, 200], [206, 210]]) {
      const seen = view([did('2026-09-23', peak), ...light], '2027-11-27', { ...year, targetKg });
      expect(seen).toMatchObject({ state: 'unproven', doubt: 'easy', nowKg: 154.3 });
    }
  });

  test('tras un mes sin entrenarlo, lo de antes ya no dice lo que da', () => {
    const back = [did('2026-10-20', 200), did('2026-12-28', 150)];
    expect(viewGoal(goal(), back, SET_ON)).toMatchObject({ start: { kg: 150 }, nowKg: 150, state: 'ontrack' });
    // A media meta: ni «a tiempo» ni «vas cerca» por lo de antes, ni «abajo» sin medirse.
    const paused = [START, did('2027-01-20', 178), did('2027-02-19', 140, 5)];
    expect(viewGoal(goal(), paused, HALF)).toMatchObject({ state: 'unproven', doubt: 'easy', nowKg: 157.5 });
  });

  test('para decirle que la intente: reciente, de pocas repeticiones y con una reserva creíble', () => {
    const three = (over: Partial<LiftSet>, date = '2027-02-10') => view([START, did(date, 160, 3, over)]);
    expect(three({ rir: 3 })).toMatchObject({ state: 'ready', nowKg: 185.8 });
    // La que pedía su programa: quizá dejó menos.
    expect(three({ rir: 3, assumed: true })).toMatchObject({ state: 'unproven', doubt: 'confirm', nowKg: 185.8 });
    // De hace siete semanas.
    expect(three({ rir: 3 }, '2027-01-02')).toMatchObject({ state: 'unproven', doubt: 'confirm' });
    expect(view([START, did('2027-02-10', 160, 6)]).state).toBe('ready');
    expect(view([START, did('2027-02-10', 150, 8)])).toMatchObject({ state: 'unproven', doubt: 'confirm', nowKg: 186.2 });
    // Adivinar cuántas quedaban, tan lejos del fallo, no la acerca a un máximo.
    for (const [kg, reps, rir] of [[162.5, 1, 4], [140, 3, 7], [140, 4, 5], [135, 1, 10], [160, 1, 6]]) {
      expect(view([START, did('2027-02-10', kg, reps, { rir })]).state, `${kg} × ${reps}, RIR ${rir}`).not.toBe('ready');
    }
  });

  test('cumplida solo si levantó ese peso después de ponerla', () => {
    expect(view([START, did('2027-02-10', 160, 6)]).doneOn).toBeNull();
    // Lo de antes no cuenta, y si partió de ahí o de más, lo que toca es la meta.
    for (const from of [180, 200]) {
      expect(view([did('2026-12-20', from), did('2027-02-10', 172)])).toMatchObject({ state: 'unproven', doubt: 'confirm', doneOn: null, expectedKg: 180 });
    }
    const done = [START, did('2027-02-12', 182.5), did('2027-02-10', 180, 2)];
    expect(view(done)).toMatchObject({ state: 'done', doneOn: '2027-02-10' });
    // Sigue cumplida aunque pase la fecha.
    expect(view(done, '2027-09-01').state).toBe('done');
    expect(view([START, did('2027-02-10', 180, 0)]).state).not.toBe('done');
  });

  test('sin series recientes no opina, y pasada la fecha lo dice', () => {
    expect(viewGoal(goal(), [], HALF).state).toBe('nodata');
    expect(viewGoal(goal(), [START, did('2027-01-20', 172)], HALF).state).toBe('nodata');
    // Entrenar solo a más de 10 repeticiones tampoco da un máximo.
    expect(view([]).state).toBe('nodata');
    expect(view([START, did('2027-04-01', 178)], DUE).state).toBe('ontrack');
    expect(view([START, did('2027-04-01', 178)], '2027-04-12')).toMatchObject({ state: 'expired', nowKg: 178 });
  });

  test('si no había series antes, el camino sale de la primera que haga', () => {
    const late = view([did('2027-01-31', 170), did('2027-02-18', 172)]);
    expect(late.start).toEqual({ date: '2027-01-31', kg: 170 });
    expect(late.expectedKg).toBeCloseTo(170 + (10 * 20) / 70, 6);
  });

  test('a su ritmo: solo si sube, con tres semanas y a menos de dos años', () => {
    // 2 kg en 50 días: los 8 que faltan son 200.
    expect(view([START, did('2027-02-10', 172)]).arrivesOn).toBe(addDays(HALF, 200));
    expect(view([START, did('2027-02-10', 170)]).arrivesOn).toBeNull();
    expect(view([START, did('2027-01-15', 172)], '2027-01-21').arrivesOn).toBeNull();
    expect(view([START, did('2027-02-10', 170.5)]).arrivesOn).toBeNull();
  });

  test('cuenta los días que lo entrenó en cuatro semanas, no las series', () => {
    const sets = ['2027-01-23', '2027-01-24', '2027-02-01', '2027-02-01', HALF].map((date) => did(date, 150, 5));
    expect(viewGoal(goal(), sets, HALF).days).toBe(3);
  });

  test('nunca se contradice, con lo que sea que haya entrenado', async () => {
    const some = fc.record({
      day: fc.integer({ min: -130, max: 140 }), kg: fc.integer({ min: 40, max: 80 }), reps: fc.integer({ min: 1, max: 12 }),
      rir: fc.constantFrom(null, 0, 1, 3, 8), assumed: fc.boolean(), nth: fc.integer({ min: 0, max: 4 }), exercise: fc.constantFrom('uno', 'otro'),
    });
    await fc.assert(
      fc.property(fc.array(some, { maxLength: 14 }), fc.integer({ min: 0, max: 130 }), (all, now) => {
        const sets = all.map(({ day, kg, assumed, ...set }) =>
          did(addDays(SET_ON, day), kg * 2.5, set.reps, { ...set, assumed: assumed && set.rir !== null }));
        const today = addDays(SET_ON, now);
        const seen = viewGoal(goal(), sets, today);
        const lifted = sets.some((s) => s.date >= SET_ON && s.date <= today && s.weightKg >= 180);
        expect(seen.state === 'done').toBe(lifted);
        if (seen.state === 'expired') expect(today > DUE).toBe(true);
        const lately = sets.filter((s) => s.date <= today && s.date > addDays(today, -42));
        if (seen.state === 'ready') {
          expect(seen.nowKg).toBeGreaterThanOrEqual(180);
          expect(lately.some((s) => s.reps <= 6)).toBe(true);
        }
        if (seen.state === 'ontrack') expect(seen.nowKg!).toBeGreaterThanOrEqual(seen.expectedKg! * 0.98 - 1e-9);
        if (seen.state === 'behind') {
          expect(seen.nowKg!).toBeLessThan(seen.expectedKg!);
          expect(lately.some((s) => s.date > SET_ON && !s.assumed && s.rir !== null && s.reps + s.rir <= 6 && s.rir <= 1 && s.nth! < 3)).toBe(true);
        }
        expect(seen.doubt !== null).toBe(seen.state === 'unproven');
        if (seen.expectedKg !== null) {
          expect(seen.expectedKg).toBeGreaterThanOrEqual(Math.min(seen.start!.kg, 180) - 1e-9);
          expect(seen.expectedKg).toBeLessThanOrEqual(180);
        }
        if (seen.arrivesOn) expect(daysBetween(today, seen.arrivesOn)).toBeGreaterThan(0);
        expect(goalText(seen, today)).not.toMatch(/undefined|null|NaN|-\d/);
        // Con las dos últimas mediciones claramente abajo, y nada mejor desde entonces, ni a tiempo ni lista.
        const upTo = sets.filter((s) => s.date <= today);
        for (const exercise of ['uno', 'otro']) {
          const heavy = upTo.filter((s) => s.exercise === exercise && !s.assumed && s.rir !== null && s.rir <= 1 && s.reps + s.rir <= 6 && s.nth! < 3);
          const days = [...new Set(heavy.map((s) => s.date))].sort().slice(-2);
          const top = Math.max(0, ...heavy.filter((s) => days.includes(s.date)).map((s) => liftTrend([{ ...s, rir: s.rir! + 1 }])[0].kg / 0.96));
          const rest = liftTrend(upTo.filter((s) => s.exercise !== exercise || s.date >= days[0])).map(({ kg }) => kg);
          if (days.length === 2 && seen.expectedKg !== null && Math.max(top, 0, ...rest) < seen.expectedKg * 0.97) {
            expect(['ontrack', 'ready']).not.toContain(seen.state);
          }
        }
        // Entrenar ligero después no la pone a tiempo ni la da por lista: hace falta mostrar más.
        if (seen.state === 'behind') {
          const later = Array.from({ length: 16 }, (_, i) => did(addDays(today, i * 7), 60, 5, { rir: 4 }));
          for (const day of [3, 20, 45, 90]) {
            const then = viewGoal(goal(), [...sets.filter((s) => s.date <= today), ...later], addDays(today, day)).state;
            expect(['ontrack', 'ready']).not.toContain(then);
          }
        }
        // Lo que haga mañana no cambia lo de hoy.
        expect(viewGoal(goal(), [...sets, did(addDays(today, 1), 200)], today)).toMatchObject({ state: seen.state, nowKg: seen.nowKg });
      }),
      { numRuns: 600 },
    );
  });
});

describe('la serie que se le pide', () => {
  test('casi al límite hoy, siempre dice si va bien o no', async () => {
    const some = fc.record({
      day: fc.integer({ min: -130, max: 99 }), weightKg: fc.integer({ min: 80, max: 179 }), reps: fc.integer({ min: 1, max: 12 }), rir: fc.constantFrom(null, 0, 1, 3),
    });
    await fc.assert(
      fc.property(fc.array(some, { maxLength: 12 }), fc.integer({ min: 1, max: 99 }), fc.integer({ min: 80, max: 179 }), fc.integer({ min: 1, max: 5 }), (all, now, kg, reps) => {
        const today = addDays(SET_ON, now);
        const sets = all.map(({ day, weightKg, reps, rir }) => did(addDays(SET_ON, day), weightKg, reps, { rir }));
        expect(viewGoal(goal(), [...sets, did(today, kg, reps, { rir: 1 })], today).doubt).not.toBe('easy');
      }),
      { numRuns: 600 },
    );
  });
});

describe('a quien va bien nunca se le dice que va abajo', () => {
  /** Lo que haría con ese peso alguien que hoy da `max`: repeticiones de sobra, contadas como las cuenta la gente. */
  const honest = (max: number, weightKg: number, reps: number, misread: number) =>
    Math.max(0, Math.floor(37 - (36 * weightKg) / max) - reps - misread);

  test('entrene lo que entrene, si su fuerza va en el camino', async () => {
    const some = fc.record({
      day: fc.integer({ min: -60, max: 99 }), part: fc.integer({ min: 50, max: 100 }), wanted: fc.integer({ min: 1, max: 10 }),
      misread: fc.integer({ min: 0, max: 1 }), logs: fc.boolean(), above: fc.integer({ min: 0, max: 10 }),
    });
    await fc.assert(
      fc.property(fc.array(some, { minLength: 1, maxLength: 25 }), fc.integer({ min: 0, max: 99 }), (all, now) => {
        const sets = all.map(({ day, part, wanted, misread, logs, above }) => {
          // 170 al ponerla, 180 en la fecha, y a veces de más; antes de ponerla no, que de ahí sale el camino.
          const max = day > 0 ? 170 + day * 0.1 + above : 170;
          const weightKg = Math.floor((max * part) / 250) * 2.5;
          const reps = Math.min(wanted, Math.floor(37 - (36 * weightKg) / max));
          const rir = logs ? honest(max, weightKg, reps, misread) : null;
          return did(addDays(SET_ON, day), weightKg, reps, { rir });
        });
        const started = [START, did('2026-12-31', 170), ...sets];
        expect(viewGoal(goal(), started, addDays(SET_ON, now)).state).not.toBe('behind');
      }),
      { numRuns: 600 },
    );
  });

  test('cumplir al pie de la letra cualquier programa de la app, anotando o no la reserva', () => {
    const max = { squat: 200, 'bench-press': 130, deadlift: 230 };
    const profile = {
      goal: 'powerlifting', daysPerWeek: 4, minutes: 60, equipment: 'gym', age: '18-39', recovery: 'good', currentVolume: null, priorities: [],
      soreAreas: [], excluded: [], unavailable: [], missingStations: [], favorites: [], weekdays: [], split: 'auto', reps: 'mixed', tools: 'any',
      supersets: false, phase: 'maintenance', otherSport: 'none', volumePreference: 'normal',
    };
    const plans: [string, ReturnType<(typeof PROGRAMS)[number]['build']>][] = [];
    for (const experience of ['beginner', 'novice', 'intermediate', 'advanced']) {
      for (const method of ['auto', 'undulating', 'linear', 'block', 'rpe-top-set']) {
        for (const meetDate of [null, addDays(SET_ON, 83)]) {
          const powerlifting = { maxes: max, focus: null, stickingPoint: null, deadliftStyle: 'conventional', meetDate };
          const answers = { ...profile, experience, method, powerlifting } as unknown as Parameters<typeof buildPlan>[0];
          plans.push([`${experience} ${method} ${meetDate}`, buildPlan(answers, { startDate: SET_ON, roundTo: 2.5 }).days]);
        }
      }
    }
    for (const program of PROGRAMS) {
      const trainingMax = Object.fromEntries(Object.entries({ ...max, ohp: 80 }).map(([slug, kg]) => [slug, kg * program.maxFactor]));
      plans.push([program.slug, program.build({ trainingMax, roundTo: 2.5, cycle: 1 })]);
    }
    let judged = 0;
    for (const [name, days] of plans) {
      const weeks = Math.max(13, ...days.map(({ week }) => week));
      for (const lift of LIFTS) {
        const slug = LIFT_SLUGS[lift];
        const top = max[slug];
        const target = Math.round((top * 1.03) / 2.5) * 2.5;
        const due = addDays(SET_ON, weeks * 7);
        for (const logs of [false, true]) {
          const sets: LiftSet[] = [did(addDays(SET_ON, -10), top)];
          for (const day of days) {
            const when = (day.week - 1) * 7 + day.day - 1;
            // Su fuerza sube justo como pide la meta.
            const real = top + ((target - top) * when) / (weeks * 7);
            for (const { slug: done, sets: planned } of day.exercises) {
              if (done !== slug) continue;
              planned.forEach((one, nth) => {
                if (one.weightKg === null) return;
                const set = { weightKg: one.weightKg, reps: one.reps, rir: logs ? honest(real, one.weightKg, one.reps, 1) : null, failed: false };
                sets.push(did(addDays(SET_ON, when), set.weightKg, set.reps, { ...reserveOf(set, one), nth }));
              });
            }
          }
          for (let week = 1; week <= weeks; week += 1) {
            const { state } = viewGoal({ lift, targetKg: target, setOn: SET_ON, dueOn: due }, sets, addDays(SET_ON, week * 7 - 1));
            expect(state, `${name}, ${lift}, semana ${week}, anota: ${logs}`).not.toBe('behind');
            judged += 1;
          }
        }
      }
    }
    expect(judged).toBeGreaterThan(3000);
  });
});

describe('lo que se dice', () => {
  const said = (sets: LiftSet[], today = HALF) => goalText(view(sets, today), today);

  test('cada estado, con sus números', () => {
    expect(said([START, did('2027-02-10', 172)])).toBe('Tu mejor máximo estimado es 172 kg. Te faltan 8 kg en 7 semanas.');
    expect(said([START, did('2027-04-01', 178)], DUE)).toBe('Tu mejor máximo estimado es 178 kg. Te faltan 2 kg y la fecha es hoy.');
    expect(said([START, did('2027-02-10', 157.5, 1, { rir: 0 })])).toBe('Andas en 157.5 kg y a esta fecha tocaban 175.');
    // Va subiendo desde 130, pero la meta pedía más.
    const slow = [did('2026-12-20', 130), did('2027-02-10', 136, 1, { rir: 0 })];
    expect(said(slow)).toBe('Andas en 136 kg y a esta fecha tocaban 155. A tu ritmo llegarías cerca del 22 de febrero de 2028.');
    expect(said([START, did('2027-02-10', 171)])).toBe('Tu mejor máximo estimado es 171 kg y a esta fecha tocaban 175. La diferencia cabe en el margen de error de un máximo estimado: otra serie pesada dirá más.');
    expect(said([START, did('2027-02-10', 130, 5)])).toMatch(/^Tu mejor máximo estimado es 170 kg y a esta fecha tocaban 175\. Todavía no se sabe si los das: .* Anótala\.$/);
    expect(said([START, did('2027-02-10', 160, 3, { rir: 3, assumed: true })])).toMatch(/^Tu mejor máximo estimado es 185\.8 kg: ya alcanza tu meta\. Confírmalo antes de intentarla: /);
    expect(said([START, did('2027-02-10', 160, 6)])).toMatch(/^Tu mejor máximo estimado es 185\.8 kg\. Inténtala .* con alguien que te cuide la barra\.$/);
    expect(said([START, did('2027-02-10', 182.5)])).toBe('Levantaste tus 180 kg el 10 de febrero.');
    expect(said([START, did('2027-04-20', 180)], '2027-04-21')).toBe('Levantaste tus 180 kg el 20 de abril, después de la fecha.');
    expect(said([])).toMatch(/^No hay series recientes de 1 a 10 repeticiones/);
    expect(said([START, did('2027-04-01', 178)], '2027-04-20')).toBe('Se acabó el plazo y tu mejor máximo estimado es 178 kg. Ponle otra fecha o cambia el peso.');
    expect(goalText(viewGoal(goal(), [START], '2027-04-20'), '2027-04-20')).toBe('Se acabó el plazo. Ponle otra fecha o quítala.');
  });

  test('fechas y plazos: el año solo si se confunde, y en días al final', () => {
    expect([longDate('2027-04-11', HALF), longDate('2026-12-20', HALF), longDate('2028-03-01', HALF)]).toEqual(['11 de abril', '20 de diciembre', '1 de marzo de 2028']);
    expect([timeLeft(HALF, addDays(HALF, 1)), timeLeft(HALF, addDays(HALF, 13)), timeLeft(HALF, addDays(HALF, 14))]).toEqual(['1 día', '13 días', '2 semanas']);
  });

  test('al elegirla: cuánto es de más y cuántos lo lograron, o por qué no se sabe', () => {
    const level = data.squat.levels[2];
    const lines = (to: number, over: { now?: number | null; level?: number | null; weeks?: number } = {}) =>
      outlook('squat', over.now === undefined ? 200 : over.now, over.level === undefined ? level : over.level, to, over.weeks ?? data.squat.weeks[2]);
    expect(lines(210)).toEqual([
      'Son 10 kg más que tu mejor máximo estimado, 200 kg: sube 5 %.',
      `De 100 competidores con tu nivel, ${data.squat.chance[2][2][2]} subieron eso o más en ese tiempo.`,
    ]);
    expect(lines(225)[1]).toMatch(/, [1-9] (subió|subieron) eso o más en ese tiempo\. Dale más tiempo o baja el peso\.$/);
    expect(lines(280)[1]).toBe('Casi ningún competidor con tu nivel subió eso o más en ese tiempo. Dale más tiempo o baja el peso.');
    expect(lines(210, { level: null })[1]).toMatch(/^Registra tu peso corporal/);
    expect([lines(210, { weeks: 5 })[1], lines(320)[1]]).toEqual(['Con menos de 6 semanas no hay con qué comparar.', 'No hay con qué comparar un cambio tan grande.']);
    expect([lines(200), lines(210, { now: null })]).toEqual([
      ['En los últimos meses ya diste para 200 kg, según tus series: la meta es levantarlos.'], ['No hay series recientes de sentadilla para estimar tu máximo.'],
    ]);
  });

  test('lo que falta se compara solo si va en camino', () => {
    const level = data.squat.levels[0];
    const going = view([START, did('2027-02-10', 172)]);
    expect(remaining(going, level, HALF)).toMatch(/^De 100 competidores con tu nivel, \d+ subieron lo que te falta en ese tiempo\.$/);
    expect([remaining(going, null, HALF), remaining(view([START, did('2027-02-10', 182.5)]), level, HALF), remaining(going, level, '2027-04-01')]).toEqual([null, null, null]);
  });

  test('en Hoy, cumplida o vencida se ve dos semanas', () => {
    const done = view([START, did('2027-02-10', 180)]);
    const late = view([START, did('2027-04-01', 178)], '2027-04-12');
    const on = (goal: typeof done, today: string) => forToday([goal], today).length;
    expect([on(done, '2027-02-24'), on(done, '2027-02-25'), on(late, '2027-04-25'), on(late, '2027-04-26')]).toEqual([1, 0, 1, 0]);
    expect(on(view([START, did('2027-02-10', 172)]), '2027-12-01')).toBe(1);
  });
});

describe('cuántos lo lograron', () => {
  test('son los de la tabla, y entre dos renglones va en medio', () => {
    const { levels, weeks, chance } = data.squat;
    expect(chanceOf('squat', levels[2], 100, 105, weeks[2])).toBe(chance[2][2][2]);
    const between = chanceOf('squat', (levels[1] + levels[2]) / 2, 100, 105, weeks[2])!;
    expect(between).toBe(Math.round((chance[1][2][2] + chance[2][2][2]) / 2));
    // Más fuerte que todos: el último nivel, sin seguir de largo.
    expect(chanceOf('squat', 400, 100, 105, weeks[2])).toBe(chance[4][2][2]);
  });

  test('sin tabla no inventa: menos de seis semanas, más de dos años, sin subir o el doble', () => {
    const ask = (to: number, weeks: number) => chanceOf('bench', 80, 100, to, weeks);
    expect([ask(105, 5), ask(105, 113), ask(100, 20), ask(95, 20), ask(200, 20)]).toEqual([null, null, null, null, null]);
    expect(ask(105, 6)).toEqual(expect.any(Number));
  });

  test('pedir más nunca es más fácil, y lo que propone es posible y es más', async () => {
    await fc.assert(
      fc.property(
        fc.constantFrom(...LIFTS), fc.integer({ min: 30, max: 260 }), fc.integer({ min: 40, max: 350 }), fc.integer({ min: 6, max: 112 }),
        (lift, level, now, weeks) => {
          let last = 100;
          for (let kg = now + 2.5; kg <= now * 1.5; kg += 2.5) {
            const n = chanceOf(lift, level, now, kg, weeks)!;
            expect(n).toBeLessThanOrEqual(last);
            expect(n).toBeGreaterThanOrEqual(0);
            last = n;
          }
          const kg = proposeKg(lift, level, now, weeks);
          expect(kg % 2.5).toBe(0);
          expect(kg).toBeGreaterThan(now);
          expect(chanceOf(lift, level, now, kg + 2.5, weeks) ?? 0).toBeLessThan(33);
          if (kg - now > 2.5) expect(chanceOf(lift, level, now, kg, weeks)).toBeGreaterThanOrEqual(33);
        },
      ),
    );
    // Sin peso corporal no se sabe el nivel: 5 %.
    expect([proposeKg('squat', null, 170, 16), proposeKg('bench', null, 20, 16)]).toEqual([177.5, 22.5]);
  });
});

describe('qué cuenta como fuerza', () => {
  test('la reserva es la que anotó o la que pedía el programa, si cumplió', () => {
    const plan = { reps: 5, weightKg: 140, rir: 2 };
    const of = (reps: number, weightKg = 140, rir: number | null = null, failed = false) => reserveOf({ weightKg, reps, rir, failed }, plan);
    expect([of(5), of(6), of(8), of(4), of(5, 145), of(5, 130)].map(({ rir }) => rir)).toEqual([2, 1, 0, null, null, 2]);
    expect([of(5), of(5, 140, 0), of(5, 140, 3)]).toEqual([{ rir: 2, assumed: true }, { rir: 0 }, { rir: 3 }]);
    // Al fallo no quedó nada, pida lo que pida el programa.
    expect(of(5, 140, null, true)).toEqual({ rir: 0 });
    // «3 a 6 con 2 en reserva»: vale en todo el rango, y arriba de él se la gastó.
    const range = (reps: number) => reserveOf({ weightKg: 100, reps, rir: null, failed: false }, { reps: 3, repsMax: 6, weightKg: null, rir: 2 }).rir;
    expect([2, 3, 6, 7, 9].map(range)).toEqual([null, 2, 2, 1, 0]);
    expect(reserveOf({ weightKg: 100, reps: 5, rir: null, failed: false }, undefined)).toEqual({ rir: null });
  });

  test('las repeticiones en reserva suben el estimado, sin pasar de diez', () => {
    const kg = (reps: number, rir: number | null) => liftTrend([did(HALF, 140, reps, { rir })])[0]?.kg;
    expect(kg(5, 2)).toBe(kg(7, null));
    expect(kg(9, 4)).toBe(kg(10, 0));
    // Más de 4 en reserva es adivinar.
    expect(kg(3, 8)).toBe(kg(7, 0));
    expect([kg(12, 0), kg(0, 3)]).toEqual([undefined, undefined]);
  });
});

describe('en la base', () => {
  const NOW = new Date('2027-02-20T18:00:00Z');
  const session = (id: string, day: string, over = {}) => ({
    id, user_id: USER, started_at: `${day}T18:00:00Z`, status: 'completed', deleted_at: null, ...over,
  });
  const row = (session_id: string, exercise_id: string, weight_kg: number, reps: number, over = {}) => ({
    id: `${session_id}-${exercise_id}-${weight_kg}`, user_id: USER, session_id, exercise_id, set_index: 0, weight_kg, reps,
    rir: null, side: 'both', set_type: 'normal', is_warmup: false, deleted_at: null, ...over,
  });
  const open = (over: Record<string, Record<string, unknown>[]> = {}) => {
    const db = fakeDb(
      {
        exercises: [['e-sq', 'squat'], ['e-bp', 'bench-press'], ['e-pb', 'paused-bench-press'], ['e-dl', 'deadlift'], ['e-su', 'sumo-deadlift'], ['e-fr', 'front-squat']].map(([id, slug]) => ({ id, slug })),
        workout_sessions: [], sets: [], session_exercises: [], body_weight_logs: [], lift_goals: [], ...over,
      },
      USER,
    );
    return { ...db, db: db.client as unknown as DbClient };
  };

  test('una por levantamiento, cuenta desde hoy, y la de otro no se ve', async () => {
    const { db, tables } = open({ lift_goals: [{ user_id: OTHER, lift: 'squat', target_kg: 300, due_on: DUE, set_on: SET_ON }] });
    await saveGoal(db, USER, { lift: 'squat', targetKg: 180, dueOn: DUE }, new Date('2027-01-01T18:00:00Z'));
    await saveGoal(db, USER, { lift: 'deadlift', targetKg: 220, dueOn: DUE }, NOW);
    await saveGoal(db, USER, { lift: 'squat', targetKg: 185, dueOn: DUE }, NOW);
    expect(tables.lift_goals).toHaveLength(3);
    const { goals } = await getGoals(db, USER, NOW);
    expect(goals.map(({ lift, targetKg, setOn, state }) => [lift, targetKg, setOn, state])).toEqual([
      ['squat', 185, '2027-02-20', 'nodata'], ['deadlift', 220, '2027-02-20', 'nodata'],
    ]);
    await deleteGoal(db, USER, 'squat');
    expect((await briefGoals(db, USER, NOW)).map(({ lift }) => lift)).toEqual(['deadlift']);
    expect(tables.lift_goals).toHaveLength(2);
  });

  test('mide con lo terminado: sumo sí; calentar, descartar, otra variante o el drop, no', async () => {
    const { db } = open({
      lift_goals: [
        { user_id: USER, lift: 'deadlift', target_kg: 220, due_on: DUE, set_on: SET_ON },
        { user_id: USER, lift: 'squat', target_kg: 180, due_on: DUE, set_on: SET_ON },
      ],
      workout_sessions: [
        session('a', '2026-12-20'), session('b', '2027-02-10'), session('c', '2027-02-12', { status: 'abandoned' }),
        // A las 11 de la noche del 14 en México ya es 15 en UTC.
        session('d', '2027-02-15', { started_at: '2027-02-15T05:00:00Z' }),
        // De hace más de un ciclo.
        session('viejo', '2026-08-01'),
      ],
      session_exercises: [
        { session_id: 'b', exercise_id: 'e-sq', position: 0, target_rep_min: null, target_rir: null, planned_sets: [{ reps: 5, weightKg: 150, pct: null, rir: 2 }] },
        // De una rutina: el mismo rango para todas. Aquí manda lo que anotó.
        { session_id: 'a', exercise_id: 'e-su', position: 1, target_rep_min: 1, target_rep_max: 5, target_rir: 1, planned_sets: [] },
      ],
      sets: [
        row('a', 'e-su', 200, 1, { rir: 0 }), row('b', 'e-su', 207.5, 1), row('a', 'e-sq', 170, 1), row('b', 'e-sq', 150, 5),
        row('b', 'e-sq', 200, 1, { is_warmup: true, id: 'w' }), row('b', 'e-sq', 210, 1, { set_type: 'drop', id: 'x' }),
        row('b', 'e-fr', 220, 1), row('c', 'e-sq', 230, 1), row('d', 'e-dl', 190, 1), row('viejo', 'e-sq', 250, 1),
      ],
      body_weight_logs: [{ user_id: USER, weight_kg: 88, log_date: '2027-02-01' }, { user_id: USER, weight_kg: 90, log_date: '2027-01-01' }],
    });
    const { goals, now, bodyweightKg, today } = await getGoals(db, USER, NOW);
    expect([today, bodyweightKg]).toEqual(['2027-02-20', 88]);
    // 150 × 5 con 2 en reserva, como pedía el programa: 7 repeticiones.
    expect(now).toEqual({ squat: 180, bench: null, deadlift: 207.5 });
    expect(goals.map(({ lift, state, days, points }) => [lift, state, days, points.map(({ date }) => date)])).toEqual([
      // La reserva la pedía el programa, no la anotó: falta confirmarlo.
      ['squat', 'unproven', 1, ['2026-12-20', '2027-02-10']],
      ['deadlift', 'ontrack', 2, ['2026-12-20', '2027-02-10', '2027-02-14']],
    ]);
    expect((await briefGoals(db, USER, NOW))[0]).not.toHaveProperty('points');
  });

  test('levantarla con pausa también la cumple, y una serie al fallo sin anotar reserva no infla nada', async () => {
    const { db } = open({
      lift_goals: [{ user_id: USER, lift: 'bench', target_kg: 120, due_on: DUE, set_on: SET_ON }],
      workout_sessions: [session('a', '2027-02-10'), session('b', '2027-02-15')],
      session_exercises: [
        { session_id: 'a', exercise_id: 'e-bp', position: 0, target_rep_min: 3, target_rep_max: 8, target_rir: 3, planned_sets: [] },
      ],
      sets: [row('a', 'e-bp', 100, 5, { set_type: 'failure' }), row('b', 'e-pb', 105, 1, { rir: 0 })],
    });
    // Ni las 3 en reserva que pedía la rutina, ni más de 112.5.
    expect((await getGoals(db, USER, NOW)).now.bench).toBe(112.5);
    const [first] = await briefGoals(db, USER, NOW);
    expect(first).toMatchObject({ state: 'ontrack', nowKg: 112.5, start: { date: '2027-02-10', kg: 112.5 } });
    // Con pausa se levanta menos: 95 al límite no prueba que ande abajo.
    const paused = open({
      lift_goals: [{ user_id: USER, lift: 'bench', target_kg: 125, due_on: DUE, set_on: SET_ON }],
      workout_sessions: [session('a', '2026-12-28'), session('b', '2027-01-20'), session('c', '2027-02-15')],
      sets: [row('a', 'e-bp', 112.5, 1), row('b', 'e-bp', 80, 5), row('c', 'e-pb', 95, 1, { rir: 0 })],
    });
    expect((await briefGoals(paused.db, USER, NOW))[0]).toMatchObject({ state: 'unproven', doubt: 'easy', nowKg: 112.5 });
    await saveGoal(db, USER, { lift: 'bench', targetKg: 105, dueOn: DUE }, new Date('2027-02-01T18:00:00Z'));
    expect((await briefGoals(db, USER, NOW))[0]).toMatchObject({ state: 'done', doneOn: '2027-02-15' });
  });

  test('la cuarta serie ya viene cansada: sola no dice que va abajo', async () => {
    const state = async (tired: number) => {
      const { db } = open({
        lift_goals: [{ user_id: USER, lift: 'squat', target_kg: 180, due_on: DUE, set_on: SET_ON }],
        workout_sessions: [session('a', '2026-12-20'), session('b', '2027-01-15'), session('c', '2027-02-10')],
        sets: [
          row('a', 'e-sq', 170, 1), row('b', 'e-sq', 120, 5),
          ...[0, 1, 2, 3].map((nth) => row('c', 'e-sq', 140, 3, { id: `c${nth}`, set_index: nth, rir: nth === tired ? 0 : 3 })),
        ],
      });
      return (await briefGoals(db, USER, NOW))[0].state;
    };
    expect([await state(0), await state(2), await state(3)]).toEqual(['behind', 'behind', 'unproven']);
  });

  test('sin metas, Hoy solo hace una consulta', async () => {
    const { db } = open();
    const from = vi.spyOn(db, 'from');
    expect(await briefGoals(db, USER, NOW)).toEqual([]);
    expect(from).toHaveBeenCalledTimes(1);
  });
});

describe('lo que acepta la API', () => {
  test('de mañana a dos años, y pesos que existen', () => {
    vi.useFakeTimers({ now: new Date('2027-02-20T18:00:00Z') });
    const ok = (over: object) => goalSchema.safeParse({ lift: 'bench', targetKg: 120, dueOn: '2027-06-01', ...over }).success;
    expect(ok({})).toBe(true);
    expect([ok({ dueOn: '2027-02-21' }), ok({ dueOn: '2027-02-20' }), ok({ dueOn: '2029-02-19' }), ok({ dueOn: '2029-02-20' })]).toEqual([true, false, true, false]);
    expect([ok({ targetKg: 0 }), ok({ targetKg: 1001 }), ok({ targetKg: 120.3 }), ok({ targetKg: 122.5 }), ok({ lift: 'press' }), ok({ extra: 1 })]).toEqual([
      false, false, false, true, false, false,
    ]);
  });
});

test('la migración quita todos los permisos antes de dar los suyos y solo deja al dueño', () => {
  const sql = readFileSync(new URL('../db/migrations/0012_lift_goals.sql', import.meta.url), 'utf8');
  const revoke = sql.indexOf('revoke all on public.lift_goals from anonymous, authenticated');
  expect(revoke).toBeGreaterThan(-1);
  expect(sql.indexOf('grant ')).toBeGreaterThan(revoke);
  expect(sql).toContain('enable row level security');
  expect(sql).toMatch(
    /create policy "lift_goals own all"[\s\S]*using \(user_id = \(select auth\.uid\(\)\)\)\s+with check \(user_id = \(select auth\.uid\(\)\)\)/,
  );
});
