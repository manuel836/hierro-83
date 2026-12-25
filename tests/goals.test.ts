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
import { reserveOf } from '../lib/stats/lifts';
import { liftTrend, type LiftSet } from '../lib/stats/powerlifting';
import { goalSchema } from '../lib/validation/goals';
import { fakeDb } from './fake-db';

const USER = '11111111-1111-4111-8111-111111111111';
const OTHER = '22222222-2222-4222-8222-222222222222';
const SET_ON = '2027-01-01';
/** 100 días después. */
const DUE = '2027-04-11';
const goal = (over: Partial<Goal> = {}): Goal => ({ lift: 'squat', targetKg: 180, dueOn: DUE, setOn: SET_ON, ...over });
const did = (date: string, weightKg: number, reps = 1, rir: number | null = null): LiftSet => ({ lift: 'squat', date, weightKg, reps, rir });
/** Partió de 170. */
const START = did('2026-12-20', 170);
/** Día 50: a la mitad del camino tocan 175. */
const HALF = '2027-02-20';
const view = (sets: LiftSet[], today = HALF, over: Partial<Goal> = {}) => viewGoal(goal(over), sets, today);

afterEach(() => vi.useRealTimers());

describe('cómo va', () => {
  test('a tiempo hasta 2 % abajo de lo que tocaba; más abajo, atrasado', () => {
    expect(view([START, did('2027-02-10', 172)])).toMatchObject({
      state: 'ontrack', nowKg: 172, start: { date: SET_ON, kg: 170 }, expectedKg: 175,
    });
    expect(view([START, did('2027-02-10', 171)]).state).toBe('behind');
    expect(view([START, did('2027-02-10', 178)]).state).toBe('ontrack');
  });

  test('una descarga o un mal día no lo atrasan; seis semanas sin igualarlo, sí', () => {
    const peak = did('2027-01-20', 176);
    expect(view([START, peak, did('2027-02-18', 150)]).nowKg).toBe(176);
    expect(view([START, peak, did('2027-02-18', 150)]).state).toBe('ontrack');
    expect(view([START, peak, did('2027-03-02', 165)], '2027-03-04').state).toBe('behind');
  });

  test('cumplida solo si levantó ese peso después de ponerla', () => {
    // 160 × 6 estiman 185.8: ya da, pero no la ha levantado.
    expect(view([START, did('2027-02-10', 160, 6)])).toMatchObject({ state: 'ready', doneOn: null });
    // Lo de antes no cuenta, y si partió de ahí o de más, lo que toca es la meta.
    for (const from of [180, 200]) {
      expect(view([did('2026-12-20', from), did('2027-02-10', 172)])).toMatchObject({ state: 'behind', doneOn: null, expectedKg: 180 });
    }
    const done = [START, did('2027-02-12', 182.5), did('2027-02-10', 180, 2)];
    expect(view(done)).toMatchObject({ state: 'done', doneOn: '2027-02-10' });
    // Sigue cumplida aunque pase la fecha.
    expect(view(done, '2027-09-01').state).toBe('done');
    expect(view([START, did('2027-02-10', 180, 0)]).state).not.toBe('done');
  });

  test('sin series recientes no opina, y pasada la fecha lo dice', () => {
    expect(view([]).state).toBe('nodata');
    expect(view([START], '2027-02-20').state).toBe('nodata');
    expect(view([START, did('2027-04-01', 178)], '2027-04-11').state).toBe('ontrack');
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
    expect(view(sets).days).toBe(3);
  });

  test('nunca se contradice, con lo que sea que haya entrenado', async () => {
    const some = fc.record({ day: fc.integer({ min: -60, max: 140 }), kg: fc.integer({ min: 40, max: 80 }), reps: fc.integer({ min: 1, max: 12 }) });
    await fc.assert(
      fc.property(fc.array(some, { maxLength: 12 }), fc.integer({ min: 0, max: 130 }), (all, now) => {
        const sets = all.map(({ day, kg, reps }) => did(addDays(SET_ON, day), kg * 2.5, reps));
        const today = addDays(SET_ON, now);
        const seen = view(sets, today);
        const lifted = sets.some((s) => s.date >= SET_ON && s.date <= today && s.weightKg >= 180);
        expect(seen.state === 'done').toBe(lifted);
        if (seen.state === 'expired') expect(today > DUE).toBe(true);
        if (seen.state === 'ready') expect(seen.nowKg).toBeGreaterThanOrEqual(180);
        if (seen.state === 'behind') expect(seen.nowKg!).toBeLessThan(seen.expectedKg!);
        if (seen.start && seen.expectedKg !== null) {
          expect(seen.expectedKg).toBeGreaterThanOrEqual(Math.min(seen.start.kg, 180) - 1e-9);
          expect(seen.expectedKg).toBeLessThanOrEqual(180);
        }
        if (seen.arrivesOn) expect(daysBetween(today, seen.arrivesOn)).toBeGreaterThan(0);
        // Lo que haga mañana no cambia lo de hoy.
        expect(view([...sets, did(addDays(today, 1), 200)], today)).toMatchObject({ state: seen.state, nowKg: seen.nowKg });
      }),
      { numRuns: 400 },
    );
  });
});

describe('lo que se dice', () => {
  const said = (sets: LiftSet[], today = HALF) => goalText(view(sets, today), today);

  test('cada estado, con sus números', () => {
    expect(said([START, did('2027-02-10', 172)])).toBe('Hoy darías para 172 kg. Te faltan 8 kg en 7 semanas.');
    expect(said([START, did('2027-02-10', 171)])).toBe('Hoy darías para 171 kg y a esta fecha tocaban 175. A tu ritmo llegarías cerca del 15 de mayo de 2028.');
    expect(said([START, did('2027-02-10', 170)])).toBe('Hoy darías para 170 kg y a esta fecha tocaban 175.');
    expect(said([START, did('2027-02-10', 160, 6)])).toMatch(/^Tu máximo estimado ya es 185\.8 kg\. Inténtala .* con alguien que te cuide la barra\.$/);
    expect(said([START, did('2027-02-10', 182.5)])).toBe('Levantaste tus 180 kg el 10 de febrero.');
    expect(said([])).toMatch(/^No hay series de 1 a 10 repeticiones/);
    expect(said([START, did('2027-04-01', 178)], '2027-04-20')).toBe('Se acabó el plazo y tu máximo estimado es 178 kg. Ponle otra fecha o cambia el peso.');
    expect(said([START], '2027-04-20')).toBe('Se acabó el plazo. Ponle otra fecha o quítala.');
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
      'Son 10 kg más que tu máximo estimado de hoy, 200 kg: sube 5 %.',
      `De 100 competidores con tu nivel, ${data.squat.chance[2][2][2]} subieron eso o más en ese tiempo.`,
    ]);
    expect(lines(225)[1]).toMatch(/, [1-9] (subió|subieron) eso o más en ese tiempo\. Dale más tiempo o baja el peso\.$/);
    expect(lines(280)[1]).toBe('Casi ningún competidor con tu nivel subió eso o más en ese tiempo. Dale más tiempo o baja el peso.');
    expect(lines(210, { level: null })[1]).toMatch(/^Registra tu peso corporal/);
    expect([lines(210, { weeks: 5 })[1], lines(320)[1]]).toEqual(['Con menos de 6 semanas no hay con qué comparar.', 'No hay con qué comparar un cambio tan grande.']);
    expect([lines(200), lines(210, { now: null })]).toEqual([
      ['Según tus series ya das para 200 kg: la meta es levantarlos.'], ['No hay series recientes de sentadilla para estimar tu máximo de hoy.'],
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
    const of = (reps: number, weightKg = 140, rir: number | null = null) => reserveOf({ weightKg, reps, rir }, plan);
    expect([of(5), of(6), of(8), of(4), of(5, 145), of(5, 130), of(5, 140, 0)]).toEqual([2, 1, 0, null, null, 2, 0]);
    // «3 a 6 con 2 en reserva»: vale en todo el rango, y arriba de él se la gastó.
    const range = (reps: number) => reserveOf({ weightKg: 100, reps, rir: null }, { reps: 3, repsMax: 6, weightKg: null, rir: 2 });
    expect([2, 3, 6, 7, 9].map(range)).toEqual([null, 2, 2, 1, 0]);
    expect(reserveOf({ weightKg: 100, reps: 5, rir: null }, undefined)).toBeNull();
  });

  test('las repeticiones en reserva suben el estimado, sin pasar de diez', () => {
    const kg = (reps: number, rir: number | null) => liftTrend([did(HALF, 140, reps, rir)])[0]?.kg;
    expect(kg(5, 2)).toBe(kg(7, null));
    expect(kg(9, 4)).toBe(kg(10, 0));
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
        exercises: [['e-sq', 'squat'], ['e-bp', 'bench-press'], ['e-dl', 'deadlift'], ['e-su', 'sumo-deadlift'], ['e-fr', 'front-squat']].map(([id, slug]) => ({ id, slug })),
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
        session('viejo', '2026-10-01'),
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
      ['squat', 'ready', 1, ['2026-12-20', '2027-02-10']],
      ['deadlift', 'ontrack', 2, ['2026-12-20', '2027-02-10', '2027-02-14']],
    ]);
    expect((await briefGoals(db, USER, NOW))[0]).not.toHaveProperty('points');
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
