/** Día de competencia: qué intentos, qué pedir después de cada uno, a qué hora y en qué va. */
import * as fc from 'fast-check';
import { describe, expect, test } from 'vitest';
import { lighter, oddsOfBest, planAttempts, withAttempt } from '../lib/meet/attempts';
import { apart, attemptAt, clockText, foldLate, openerLimit, warmupSets } from '../lib/meet/clock';
import {
  agree, ask, freshDay, mark, nextAt, offSchedule, replan, shift, stageOf, stopLift, tally, tellFeel, undo,
} from '../lib/meet/day';
import { advise } from '../lib/meet/next';
import { LIFTS, type Clock, type Feel, type Lift, type LiftDay, type Meet, type Style, type Three } from '../lib/meet/types';

const STYLES: Style[] = ['safe', 'normal', 'bold'];
const CLOCK: Clock = { startsAt: '10:00', lifters: 12, groups: 1, group: 1, before: 5, late: 0 };
const meetOf = (bests: Partial<Record<Lift, number>> = { squat: 180, bench: 120, deadlift: 200 }): Meet => ({
  id: 'x', date: '2027-03-06', style: 'normal', clock: CLOCK, started: true, saved: false,
  lifts: Object.fromEntries(Object.entries(bests).map(([lift, kg]) => [lift, freshDay(kg, 'normal')])),
});
/** Hoy a esa hora, en la zona del teléfono. */
const at = (hours: number, minutes: number) => new Date(2027, 2, 6, hours, minutes);
const day = (over: Partial<LiftDay> = {}): LiftDay => ({ ...freshDay(180, 'normal'), ...over });
const done = (...all: [number, Feel][]) =>
  all.map(([kg, feel]) => ({ kg, feel, good: ['easy', 'right', 'hard'].includes(feel), at: '' }));

describe('los tres intentos', () => {
  test('salen de su mejor marca y de qué tanto arriesga', () => {
    expect(STYLES.map((style) => planAttempts(180, style))).toEqual([
      [157.5, 170, 177.5], [162.5, 172.5, 182.5], [165, 177.5, 187.5],
    ]);
    expect(planAttempts(100, 'normal')).toEqual([90, 97.5, 100]);
    expect(planAttempts(20, 'safe')).toEqual([25, 27.5, 30]);
  });

  test('siempre los acepta el juez, y se abre donde casi nunca se falla', async () => {
    await fc.assert(
      fc.property(fc.integer({ min: 60, max: 1000 }).map((n) => n / 2), fc.constantFrom(...STYLES), (best, style) => {
        const plan = planAttempts(best, style);
        for (const kg of plan) expect(kg % 2.5).toBe(0);
        expect(plan[1] - plan[0]).toBeGreaterThanOrEqual(2.5);
        expect(plan[2] - plan[1]).toBeGreaterThanOrEqual(2.5);
        if (best >= 60) expect(plan[0] / best).toBeLessThanOrEqual(0.94);
        for (const lift of LIFTS) if (best >= 60) expect(oddsOfBest(lift, 1, plan[0], best)).toBeGreaterThanOrEqual(92);
      }),
    );
  });

  test('cambiar uno mueve solo a los que ya no caben', () => {
    const plan: Three = [162.5, 172.5, 182.5];
    expect(withAttempt(plan, 0, 165)).toEqual([165, 172.5, 182.5]);
    expect(withAttempt(plan, 0, 175)).toEqual([175, 177.5, 182.5]);
    expect(withAttempt(plan, 2, 170)).toEqual([165, 167.5, 170].map((kg, i) => (i === 0 ? 162.5 : kg)));
    expect(withAttempt(plan, 1, 171)).toEqual([162.5, 170, 182.5]);
    expect(withAttempt([25, 27.5, 30], 0, 10)).toEqual([25, 27.5, 30]);
  });

  test('si el último calentamiento salió pesado, baja 3 % en todo', () => {
    expect(lighter([162.5, 172.5, 182.5])).toEqual([157.5, 167.5, 177.5]);
    expect(lighter([40, 42.5, 45])).toEqual([37.5, 40, 42.5]);
  });

  test('los porcentajes son los de la tabla, y sin casos suficientes no dice nada', () => {
    expect([oddsOfBest('squat', 1, 162.5, 180), oddsOfBest('bench', 3, 102, 100), oddsOfBest('squat', 3, 100, 180)]).toEqual([93, 51, null]);
    expect(oddsOfBest('squat', 1, 162.5, 0)).toBeNull();
    // La tabla llega hasta 120 %: más allá no se inventa.
    expect([oddsOfBest('squat', 1, 214, 180), oddsOfBest('squat', 1, 217.5, 180)]).toEqual([85, null]);
  });
});

describe('qué pedir después', () => {
  const asks = (lift: Lift, ...all: [number, Feel][]) => advise(lift, day({ attempts: done(...all) }))?.kg;

  test('válido: su plan, un poco más si le sobró y poco si salió al límite', () => {
    expect([asks('squat', [162.5, 'right']), asks('squat', [162.5, 'easy']), asks('squat', [162.5, 'hard'])]).toEqual([172.5, 175, 167.5]);
    const second = (feel: Feel) => asks('squat', [162.5, 'right'], [172.5, feel]);
    expect([second('right'), second('easy'), second('hard')]).toEqual([182.5, 185, 175]);
  });

  test('sin tocar el plan nunca propone menos, y lo que dice es lo que hace', () => {
    for (const style of STYLES) {
      for (let best = 25; best <= 400; best += 0.5) {
        const plan = planAttempts(best, style);
        for (const n of [1, 2]) {
          const tip = (lift: Lift, feel: Feel) =>
            advise(lift, day({ plan, attempts: done(...plan.slice(0, n).map((kg): [number, Feel] => [kg, feel])) }))!;
          expect(tip('squat', 'right')).toMatchObject({ kg: plan[n], why: 'Va como esperabas: el salto de tu plan.' });
          for (const lift of LIFTS) {
            const { kg, why } = tip(lift, 'easy');
            expect(kg).toBeGreaterThanOrEqual(plan[n]);
            expect(why).toBe(kg > plan[n] ? 'Te sobró: sube más que en tu plan.' : 'Te sobró, y tu plan ya sube bastante: síguelo.');
          }
        }
      }
    }
  });

  test('con el plan cambiado a mano lo sigue, y si el salto es enorme lo dice', () => {
    const after = (opener: number, feel: Feel) => advise('squat', day({ plan: [opener, 172.5, 182.5], attempts: done([opener, feel]) }))!;
    expect(after(152.5, 'right')).toMatchObject({ kg: 172.5, why: 'Va como esperabas: el salto de tu plan.', past: 'De 100 saltos así, 85 salieron válidos.' });
    expect(after(152.5, 'easy')).toMatchObject({ kg: 175, why: 'Te sobró: sube más que en tu plan.' });
    for (const feel of ['right', 'easy'] as const) {
      expect(after(130, feel)).toMatchObject({ kg: 147.5, why: 'Tu plan sube demasiado de un intento a otro: mejor menos.' });
    }
  });

  test('nulo: el mismo peso, y ponen el mismo si no dice nada', () => {
    for (const why of ['strength', 'technique'] as const) {
      expect(advise('squat', day({ attempts: done([162.5, why]) }))).toMatchObject({ kg: 162.5, leastKg: 162.5, defaultKg: 162.5 });
    }
    const said = (...all: [number, Feel][]) => advise('deadlift', day({ attempts: done(...all) }))!;
    expect(said([162.5, 'strength']).past).toBe('De 100 que fallaron el primero, 72 sacaron el segundo al repetirlo y 11 acabaron con tres nulos.');
    expect(said([162.5, 'right'], [172.5, 'strength']).past).toBe('De 100 que repitieron el segundo, 35 lo sacaron.');
    expect(said([162.5, 'right'], [172.5, 'strength']).why).toContain('Ya tienes uno válido');
    expect(said([162.5, 'strength'], [162.5, 'strength']).past).toMatch(/^De 100 con dos nulos, \d+ salvaron el tercero\.$/);
  });

  test('si salvó el primero al repetirlo, el tercero sigue desde su segundo escalón', () => {
    expect(asks('squat', [162.5, 'technique'], [162.5, 'right'])).toBe(172.5);
    expect(asks('squat', [162.5, 'technique'], [162.5, 'easy'])).toBe(175);
    // Con escalones distintos se nota: de 90 toca 97.5, no el salto chico del final.
    const uneven = day({ plan: [90, 97.5, 100], attempts: done([90, 'strength'], [90, 'right']) });
    expect(advise('bench', uneven)?.kg).toBe(97.5);
  });

  test('sin saber cómo salió, o con los tres hechos, no hay consejo', () => {
    expect(advise('squat', day())).toBeNull();
    expect(advise('squat', day({ attempts: [{ kg: 160, good: true, feel: null, at: '' }] }))).toBeNull();
    expect(asks('squat', [162.5, 'right'], [172.5, 'right'], [182.5, 'right'])).toBeUndefined();
  });
});

describe('a qué hora', () => {
  const order = (clock: Partial<Clock>, lift: number, n: number) => clockText(attemptAt({ ...CLOCK, ...clock }, lift, n));

  test('un minuto por intento y el descanso del reglamento entre levantamientos', () => {
    expect([1, 2, 3].map((n) => order({}, 0, n))).toEqual(['10:05', '10:17', '10:29']);
    // 36 min de sentadilla y 20 de descanso.
    expect([order({}, 1, 1), order({}, 2, 1)]).toEqual(['11:01', '11:57']);
    // Con dos grupos pasa primero el otro, y se descansa 10.
    expect([order({ groups: 2, group: 2 }, 0, 1), order({ groups: 2, group: 2 }, 1, 1)]).toEqual(['10:41', '12:03']);
    // Con tres levantadores, la ronda dura seis.
    expect([1, 2].map((n) => order({ lifters: 3, before: 0 }, 0, n))).toEqual(['10:00', '10:06']);
  });

  test('con cuánto abre se cambia hasta 3 minutos antes de que empiece su grupo, no su intento', () => {
    const limit = (clock: Partial<Clock>, lift: number) => clockText(openerLimit({ ...CLOCK, ...clock }, lift));
    expect([limit({}, 0), limit({ before: 11 }, 0), limit({}, 1)]).toEqual(['9:57', '9:57', '10:53']);
    // Del segundo grupo, 3 antes de que acabe el primero.
    expect(limit({ groups: 2, group: 2 }, 0)).toBe('10:33');
    // Con cinco antes ya pasó cuando toca la última serie de calentamiento.
    expect(attemptAt(CLOCK, 0, 1) - warmupSets('squat', 162.5).at(-1)!.before).toBeGreaterThan(openerLimit(CLOCK, 0));
  });

  test('al escribir «14» se pasa por «1»: cuántos van antes no se pierde', () => {
    expect(order({ lifters: 1, before: 9 }, 0, 1)).toBe('10:00');
    expect(order({ lifters: 14, before: 9 }, 0, 1)).toBe('10:09');
    expect(order({ groups: 1, group: 3 }, 0, 1)).toBe('10:05');
  });

  test('la diferencia va por el lado corto del reloj, y si es enorme no es retraso', () => {
    expect([apart(605, 655), apart(605, 595), apart(1430, 10), apart(10, 1430), apart(605, 1200)]).toEqual([50, -10, 20, -20, null]);
  });

  test('al volver al plan, el retraso se ve en la hora de inicio', () => {
    expect(foldLate({ ...CLOCK, startsAt: '09:00', late: 15 })).toEqual({ ...CLOCK, startsAt: '09:15', late: 0 });
    expect(foldLate({ ...CLOCK, startsAt: '09:00', late: -5 }).startsAt).toBe('08:55');
  });

  test('el calentamiento sube sin repetir pesos y termina 7 minutos antes', () => {
    expect(warmupSets('squat', 162.5).map(({ kg, reps, before }) => [kg, reps, before])).toEqual([
      [20, 8, 27], [65, 5, 23], [85, 3, 19], [110, 2, 15], [130, 1, 11], [145, 1, 7],
    ]);
    expect(warmupSets('bench', 40).map(({ kg }) => kg)).toEqual([20, 25, 30, 35]);
    for (const lift of LIFTS) {
      for (let opener = 25; opener <= 400; opener += 2.5) {
        const sets = warmupSets(lift, opener);
        expect(sets.every(({ kg, before }, i) => kg < opener && (!i || (kg > sets[i - 1].kg && before < sets[i - 1].before)))).toBe(true);
        if (opener >= 60) expect(sets.at(-1)!.before).toBe(7);
      }
    }
  });
});

describe('el día', () => {
  const act = (meet: Meet, ...steps: ((m: Meet) => Meet)[]) => steps.reduce((m, step) => step(m), meet);
  const good = (h = 10, m = 5) => (meet: Meet) => mark(meet, true, at(h, m));
  const bad = (h = 10, m = 5) => (meet: Meet) => mark(meet, false, at(h, m));
  const felt = (feel: Feel) => (meet: Meet) => tellFeel(meet, feel);
  const wants = (kg: number) => (meet: Meet) => ask(meet, kg);

  test('de un intento al siguiente, y de un levantamiento a otro', () => {
    const one = act(meetOf(), good());
    expect(stageOf(meetOf())).toEqual({ name: 'lift', lift: 'squat', number: 1, kg: 162.5 });
    expect(stageOf(one)).toEqual({ name: 'feel', lift: 'squat', number: 1 });
    const two = act(one, felt('right'));
    expect(stageOf(two)).toEqual({ name: 'ask', lift: 'squat', number: 2 });
    const three = act(two, wants(172.5));
    expect(stageOf(three)).toEqual({ name: 'lift', lift: 'squat', number: 2, kg: 172.5 });
    // El tercero no pregunta nada: sigue la banca.
    const four = act(three, good(10, 17), felt('right'), wants(182.5), bad(10, 29));
    expect(stageOf(four)).toMatchObject({ name: 'lift', lift: 'bench', number: 1 });
    expect(tally(four)).toEqual({ best: { squat: 172.5 }, totalKg: null, noTotal: [] });
    expect(clockText(nextAt(four, 'bench'))).toBe('11:01');
  });

  test('nunca se pide menos de lo que acepta el juez', () => {
    expect(stageOf(act(meetOf(), good(), felt('hard'), wants(100)))).toMatchObject({ kg: 165 });
    expect(stageOf(act(meetOf(), bad(), felt('strength'), wants(100)))).toMatchObject({ kg: 162.5 });
    expect(stageOf(act(meetOf(), good(), felt('hard'), wants(171)))).toMatchObject({ kg: 170 });
  });

  test('tres nulos: sin total, pero se puede seguir', () => {
    const out = act(meetOf(), bad(), felt('strength'), wants(162.5), bad(10, 17), felt('strength'), wants(162.5), bad(10, 29));
    expect(tally(out)).toEqual({ best: {}, totalKg: null, noTotal: ['squat'] });
    expect(stageOf(out)).toMatchObject({ lift: 'bench' });
  });

  test('puede dejar un levantamiento, y el que no compite no estorba', () => {
    const only = meetOf({ bench: 100, deadlift: 200 });
    const stopped = act(only, good(), felt('hard'), stopLift);
    expect(stageOf(stopped)).toMatchObject({ lift: 'deadlift' });
    const end = act(stopped, good(11, 0), stopLift);
    expect(stageOf(end)).toEqual({ name: 'end' });
    expect(tally(end).totalKg).toBe(90 + planAttempts(200, 'normal')[0]);
    expect(act(end, good(), stopLift, felt('easy'), wants(300))).toBe(end);
  });

  test('al cambiar la apertura no se salta ni repite series de calentamiento', () => {
    // De 62.5 a 60 son cinco series y no seis: falta la misma, la de los 7 minutos.
    const light = day({ plan: [62.5, 67.5, 70], warm: 5 });
    const next = replan('squat', light, [60, 65, 67.5]);
    expect(next.warm).toBe(4);
    expect(warmupSets('squat', 60)[next.warm]).toMatchObject({ kg: 55, before: 7 });
    for (const lift of LIFTS) {
      for (let from = 25; from <= 200; from += 2.5) {
        for (let to = 25; to <= 200; to += 12.5) {
          const [old, now] = [warmupSets(lift, from), warmupSets(lift, to)];
          for (let warm = 0; warm <= old.length; warm += 1) {
            const after = replan(lift, day({ plan: [from, from + 5, from + 10], warm }), [to, to + 5, to + 10]);
            // Terminado sigue terminado; si no, la que sigue es la de sus minutos o la siguiente.
            if (warm === old.length) expect(after.warm).toBe(now.length);
            else expect(now.slice(after.warm)).toEqual(now.filter(({ before }) => before <= old[warm].before));
          }
        }
      }
    }
  });

  test('si anota a otra hora pregunta, y las horas solo se mueven si dice que sí', () => {
    const bench = (meet: Meet) => clockText(nextAt(meet, 'bench'));
    const tardy = act(meetOf(), good(10, 30));
    expect(offSchedule(tardy)).toEqual({ minutes: 25, noted: 630, due: 605 });
    expect(bench(tardy)).toBe('11:01');
    const yes = agree(tardy);
    expect([bench(yes), offSchedule(yes)]).toEqual(['11:26', null]);
    // Lo anotó después: nada se mueve, y no vuelve a preguntar.
    const no = shift(tardy, 0);
    expect([bench(no), offSchedule(no), agree(no)]).toEqual(['11:01', null, no]);
    // Corregir ese intento regresa sus horas, no las que movió a mano.
    expect(undo(yes).clock).toEqual(CLOCK);
    expect(undo(shift(yes, 5)).clock.late).toBe(5);
    expect(shift(meetOf(), -5).clock.late).toBe(-5);
  });

  test('pregunta con 50 minutos de retraso o con el tercero anotado tarde, no por un ratito ni al ensayar', () => {
    const minutes = (meet: Meet) => offSchedule(meet)?.minutes;
    expect([[10, 55], [9, 55], [10, 9], [20, 0]].map(([h, m]) => minutes(act(meetOf(), good(h, m))))).toEqual([50, -10, undefined, undefined]);
    const third = act(meetOf(), good(), felt('right'), wants(172.5), good(10, 17), felt('right'), wants(182.5), good(10, 55));
    expect([minutes(third), clockText(nextAt(third, 'bench'))]).toEqual([26, '11:01']);
    expect(minutes(meetOf())).toBeUndefined();
  });

  test('todo se puede corregir, paso por paso, hasta el principio', async () => {
    const step = fc.record({ good: fc.boolean(), feel: fc.nat(2), extra: fc.nat(4), stop: fc.integer({ min: 0, max: 9 }) });
    await fc.assert(
      fc.property(fc.array(step, { maxLength: 12 }), (steps) => {
        const start = meetOf();
        const trail = [start];
        const go = (next: Meet) => {
          if (next !== trail.at(-1)) trail.push(next);
        };
        for (const { good: ok, feel, extra, stop } of steps) {
          const marked = mark(trail.at(-1)!, ok, at(10, 5));
          // A veces dice que sí van a esa hora: es parte del mismo paso.
          go(marked !== trail.at(-1) && extra % 2 ? agree(marked) : marked);
          if (stop === 0) go(stopLift(trail.at(-1)!));
          go(tellFeel(trail.at(-1)!, ok ? (['easy', 'right', 'hard'] as const)[feel] : 'strength'));
          const stage = stageOf(trail.at(-1)!);
          if (stage.name !== 'ask') continue;
          const { lifts } = trail.at(-1)!;
          const tip = advise(stage.lift, lifts[stage.lift]!)!;
          const last = lifts[stage.lift]!.attempts.at(-1)!;
          // Lo que propone es legal y no es una locura.
          expect(tip.kg % 2.5).toBe(0);
          expect(tip.kg).toBeGreaterThanOrEqual(last.kg + (last.good ? 2.5 : 0));
          expect(tip.kg).toBeLessThanOrEqual(Math.max(last.kg * 1.15, last.kg + 5));
          go(ask(trail.at(-1)!, tip.kg + extra * 2.5));
        }
        for (const lift of LIFTS) expect(trail.at(-1)!.lifts[lift]!.attempts.length).toBeLessThanOrEqual(3);
        // De regreso: cada «corregir» deja lo anotado como estaba.
        const noted = ({ lifts, clock }: Meet) => JSON.stringify([lifts, clock]);
        for (let i = trail.length - 2; i >= 0; i -= 1) {
          expect(noted(undo(trail[i + 1]))).toBe(noted(trail[i]));
        }
        expect(undo(start)).toBe(start);
      }),
      { numRuns: 400 },
    );
  });
});
