/** Qué sesión toca: por orden o, si la persona repartió su semana, por día. */
import * as fc from 'fast-check';
import { describe, expect, test } from 'vitest';
import type { DbClient } from '../lib/db/client';
import { toAnswers } from '../lib/planner/draft';
import { createPersonalProgram } from '../lib/planner/store';
import { comingUp, facing, nextUp, orderFrom, weekdayOf } from '../lib/programs/next';
import { getProgram, listPrograms } from '../lib/programs/store';
import { addDays } from '../lib/stats/calendar';
import { fakeDb, type Row } from './fake-db';

interface Day {
  week: number;
  day: number;
  status: 'pending' | 'in_progress' | 'done';
  doneOn: string | null;
}
const program = (weeks: number, perWeek: number): Day[] =>
  Array.from({ length: weeks * perWeek }, (_, i) => ({
    week: Math.floor(i / perWeek) + 1,
    day: (i % perWeek) + 1,
    status: 'pending' as const,
    doneOn: null,
  }));
const at = (days: Day[], week: number, day: number) => days.find((d) => d.week === week && d.day === day)!;
const train = (day: Day, on: string) => Object.assign(day, { status: 'done', doneOn: on });
/** «1.2»: semana 1, sesión 2. */
const says = (next: ReturnType<typeof nextUp<Day>>) =>
  next ? `${next.day.week}.${next.day.day}${next.on ? ` ${next.on}` : ''}` : null;

// 2026-12-28 es lunes.
const MON = '2026-12-28';
const on = (days: number) => addDays(MON, days);

test('0 es lunes', () => {
  expect([MON, on(5), on(6)].map(weekdayOf)).toEqual([0, 5, 6]);
});

test('la semana arranca en el primer día que toca desde que empieza', () => {
  expect(orderFrom([0, 1, 2, 3, 4, 6], on(5))).toEqual([6, 0, 1, 2, 3, 4]);
  expect(orderFrom([0, 2, 4], MON)).toEqual([0, 2, 4]);
  expect(orderFrom([4, 0, 2], on(3))).toEqual([4, 0, 2]);
});

describe('sin días de la semana, por orden', () => {
  test('la primera sin hacer, aunque haya otra más adelante hecha', () => {
    const days = program(2, 3);
    expect(says(nextUp(days, undefined, MON))).toBe('1.1');
    train(at(days, 1, 1), MON);
    train(at(days, 1, 3), MON);
    expect(says(nextUp(days, [], on(1)))).toBe('1.2');
    for (const day of days) train(day, MON);
    expect(nextUp(days, undefined, MON)).toBeNull();
  });
});

describe('con la semana repartida, por día', () => {
  /** Domingo, lunes, martes, miércoles, jueves y viernes: empezó en sábado. */
  const week = [6, 0, 1, 2, 3, 4];
  const sunday = on(6);

  test('empieza con la del día, y el sábado enseña la del domingo', () => {
    const days = program(3, 6);
    expect(says(nextUp(days, week, on(5)))).toBe(`1.1 ${sunday}`);
    expect(says(nextUp(days, week, sunday))).toBe(`1.1 ${sunday}`);
    train(days[0], sunday);
    expect(says(nextUp(days, week, sunday))).toBe(`1.2 ${on(7)}`);
  });

  test('si se salta un día, no se desfasa lo demás', () => {
    const days = program(3, 6);
    train(at(days, 1, 1), sunday);
    // Faltó lunes y martes: el miércoles toca la del miércoles.
    expect(says(nextUp(days, week, on(9)))).toBe(`1.4 ${on(9)}`);
    train(at(days, 1, 4), on(9));
    train(at(days, 1, 6), on(11));
    // El domingo siguiente ya es otra semana, aunque dejó tres sin hacer.
    expect(says(nextUp(days, week, on(13)))).toBe(`2.1 ${on(13)}`);
  });

  test('cambiar dos días de lugar no lo manda a la otra semana', () => {
    const days = program(3, 6);
    train(at(days, 1, 1), sunday);
    // El lunes hizo la del martes: el martes le toca la que dejó.
    train(at(days, 1, 3), on(7));
    expect(says(nextUp(days, week, on(7)))).toBe(`1.2 ${on(8)}`);
    expect(says(nextUp(days, week, on(8)))).toBe(`1.2 ${on(8)}`);
    train(at(days, 1, 2), on(8));
    expect(says(nextUp(days, week, on(8)))).toBe(`1.4 ${on(9)}`);
  });

  test('hacerla un día tarde no corre las demás, y la semana cambia a tiempo', () => {
    const days = program(3, 6);
    // El martes hizo la del lunes y el miércoles la del martes.
    train(at(days, 1, 1), sunday);
    train(at(days, 1, 2), on(8));
    train(at(days, 1, 3), on(9));
    expect(says(nextUp(days, week, on(9)))).toBe(`1.5 ${on(10)}`);
    // Ya no entrenó: el domingo es otra semana y el lunes le sigue.
    expect(says(nextUp(days, week, on(13)))).toBe(`2.1 ${on(13)}`);
    train(at(days, 2, 1), on(13));
    expect(says(nextUp(days, week, on(14)))).toBe(`2.2 ${on(14)}`);
    train(at(days, 2, 2), on(15));
    expect(says(nextUp(days, week, on(20)))).toBe(`3.1 ${on(20)}`);
    expect(says(nextUp(days, week, on(21)))).toBe(`3.2 ${on(21)}`);
  });

  test('una pausa larga no quema semanas', () => {
    const days = program(3, 6);
    train(at(days, 1, 1), sunday);
    train(at(days, 1, 2), on(7));
    // Tres semanas después, un miércoles: sigue en la primera.
    expect(says(nextUp(days, week, on(30)))).toBe(`1.4 ${on(30)}`);
    // Y si vuelve en domingo, empieza la segunda.
    expect(says(nextUp(days, week, on(27)))).toBe(`2.1 ${on(27)}`);
  });

  test('una suelta de más adelante no mueve el programa', () => {
    const days = program(5, 6);
    train(at(days, 1, 1), sunday);
    // Por curiosidad hizo una de la semana 5.
    train(at(days, 5, 1), on(7));
    expect(says(nextUp(days, week, on(8)))).toBe(`1.3 ${on(8)}`);
    // Y cuando llega esa semana, ya no se la vuelve a pedir.
    for (const d of days) if (d.week < 5) train(d, on(6 + (d.week - 1) * 7 + d.day - 1));
    expect(says(nextUp(days, week, on(34)))).toBe(`5.2 ${on(35)}`);
  });

  test('adelantar la de la otra semana no se salta la que le sigue', () => {
    // Entrena lunes y martes; el miércoles hizo la del otro lunes.
    const days = program(3, 2);
    train(at(days, 1, 1), MON);
    train(at(days, 1, 2), on(1));
    train(at(days, 2, 1), on(2));
    expect(says(nextUp(days, [0, 1], on(7)))).toBe(`2.2 ${on(8)}`);
    train(at(days, 2, 2), on(8));
    expect(says(nextUp(days, [0, 1], on(14)))).toBe(`3.1 ${on(14)}`);
  });

  test('sin señal, el teléfono elige por la fecha de hoy', () => {
    const days = program(3, 6).map((d) => ({ ...d, id: `${d.week}.${d.day}` }));
    const coming = comingUp(days, week, sunday);
    expect(coming.map(({ day, on: date }) => `${day.id} ${date}`)).toEqual(
      [0, 1, 2, 3, 4, 5].map((i) => `1.${i + 1} ${on(6 + i)}`),
    );
    const copy = { nextDay: coming[0].day, nextOn: coming[0].on as string | null, coming };
    const shown = (date: string, finished: string[] = []) => {
      const { nextDay, nextOn } = facing(copy, date, (id) => finished.includes(id));
      return `${nextDay!.id} ${nextOn}`;
    };
    expect(shown(sunday)).toBe(`1.1 ${sunday}`);
    // La abrió el domingo, no entrenó y el martes no hay señal.
    expect(shown(on(8))).toBe(`1.3 ${on(8)}`);
    // Ya la hizo aquí y todavía no sube.
    expect(shown(on(8), ['1.3'])).toBe(`1.4 ${on(9)}`);
    // Una copia de hace más de una semana ya no sabe: se queda como estaba.
    expect(shown(on(20))).toBe(`1.1 ${sunday}`);
    // Por orden no hay fechas que elegir.
    expect(comingUp(days, undefined, sunday)).toEqual([]);
    const plain = { nextDay: days[0], nextOn: null };
    expect(facing(plain, on(8), () => false)).toBe(plain);
  });

  test('con una abierta, esa', () => {
    const days = program(1, 6);
    at(days, 1, 5).status = 'in_progress';
    expect(says(nextUp(days, week, sunday))).toBe(`1.5 ${sunday}`);
  });

  test('al acabarse el calendario quedan las que se saltó; sin ninguna, se terminó', () => {
    const days = program(1, 6);
    for (const n of [1, 2, 4, 5, 6]) train(at(days, 1, n), on(5 + n));
    expect(says(nextUp(days, week, on(12)))).toBe('1.3');
    train(at(days, 1, 3), on(12));
    expect(nextUp(days, week, on(13))).toBeNull();
  });
});

describe('cualquier semana y cualquier desorden', () => {
  const setup = fc.record({
    weekdays: fc.subarray([0, 1, 2, 3, 4, 5, 6], { minLength: 2, maxLength: 6 }),
    start: fc.integer({ min: 0, max: 6 }),
  });

  test('quien no falta hace todo, en orden, y cada sesión en su día', async () => {
    await fc.assert(
      fc.property(setup, ({ weekdays, start }) => {
        const order = orderFrom(weekdays, on(start));
        const days = program(4, order.length);
        const made: string[] = [];
        for (let i = start; i < start + 28; i++) {
          const next = nextUp(days, order, on(i));
          if (!next || next.on !== on(i)) continue;
          expect(order[next.day.day - 1]).toBe(weekdayOf(on(i)));
          made.push(`${next.day.week}.${next.day.day}`);
          train(next.day, on(i));
        }
        expect(made).toEqual(program(4, order.length).map((d) => `${d.week}.${d.day}`));
      }),
    );
  });

  test('faltando y adelantando, siempre hay qué hacer y nunca salta más de una semana', async () => {
    await fc.assert(
      fc.property(
        setup,
        // Cada día: falta, hace la que toca, o se adelanta a otra de la misma semana.
        fc.array(fc.constantFrom('falta', 'toca', 'otra'), { minLength: 40, maxLength: 40 }),
        fc.integer({ min: 1, max: 9999 }),
        ({ weekdays, start }, plan, seed) => {
          const order = orderFrom(weekdays, on(start));
          const days = program(5, order.length);
          let reached = 1;
          plan.forEach((what, i) => {
            const today = on(start + i);
            const next = nextUp(days, order, today);
            const left = days.filter((d) => d.status === 'pending');
            expect(next === null).toBe(left.length === 0);
            if (!next) return;
            expect(next.day.status).toBe('pending');
            if (next.on) {
              expect(next.on >= today).toBe(true);
              expect(order).toContain(weekdayOf(next.on));
              expect(next.day.week).toBeLessThanOrEqual(reached + 1);
              expect(next.day.week).toBeGreaterThanOrEqual(reached);
            }
            if (what === 'falta' || (next.on && next.on !== today)) return;
            const same = left.filter((d) => d.week === next.day.week);
            train(what === 'toca' ? next.day : same[(seed + i) % same.length], today);
            reached = Math.max(...days.filter((d) => d.status === 'done').map((d) => d.week));
          });
        },
      ),
      { numRuns: 300 },
    );
  });
});

describe('de la rutina que contó a lo que sale en Hoy', () => {
  const USER = '11111111-1111-4111-8111-111111111111';
  const ID = '33333333-3333-4333-8333-333333333333';
  /** Descansa los jueves; el lunes y el sábado no los dijo. */
  const answers = toAnswers({
    goal: 'hypertrophy', experience: 'intermediate', minutes: 60, daysPerWeek: 6, weekdays: [0, 1, 2, 4, 5, 6],
    dayFocus: [
      { day: 1, groups: ['espalda'] },
      { day: 2, groups: ['pecho'] },
      { day: 4, groups: ['cuádriceps'] },
      { day: 6, groups: ['isquiotibiales', 'glúteos'] },
    ],
  });

  async function start(startedOn: string, over: object = {}) {
    const { client, tables } = fakeDb({ programs: [], program_days: [], workout_sessions: [] }, USER);
    // Lo que hace create_program (migración 0007).
    const rpc = async (_name: string, args: Row) => {
      tables.programs.push({
        id: args.p_id, user_id: args.p_user, slug: args.p_slug, name: args.p_name, weeks: args.p_weeks,
        status: 'active', started_on: args.p_started_on, config: args.p_config,
      });
      (args.p_days as Row[]).forEach((day, i) => tables.program_days.push({ id: `d${i}`, program_id: args.p_id, ...day }));
      return { data: null, error: null };
    };
    const db = Object.assign(client, { rpc }) as unknown as DbClient;
    const input = { id: ID, answers: { ...answers, ...over }, startedOn, roundTo: 2.5, replace: false };
    const program = await createPersonalProgram(db, USER, input);
    /** Lo que sale en Hoy al mediodía de esa fecha. */
    const today = async (date: string) => {
      const { active } = await listPrograms(db, USER, new Date(`${date}T18:00:00Z`));
      return [active!.nextOn, active!.nextDay!.title];
    };
    const finish = async (date: string) => {
      const { active } = await listPrograms(db, USER, new Date(`${date}T18:00:00Z`));
      tables.workout_sessions.push({
        id: `s-${date}`, user_id: USER, program_day_id: active!.nextDay!.id, status: 'completed', started_at: `${date}T18:00:00Z`,
      });
    };
    return { db, program, today, finish };
  }

  test('la empieza un jueves de descanso: el domingo le toca lo del domingo', async () => {
    const { program, today, finish } = await start(on(3));
    expect(program.config!.weekdays).toEqual([4, 5, 6, 0, 1, 2]);
    expect(await today(on(3))).toEqual([on(4), 'Cuádriceps']);
    await finish(on(4));
    expect((await today(on(4)))[0]).toBe(on(5));
    // Faltó el sábado.
    expect(await today(on(6))).toEqual([on(6), 'Femoral y glúteo']);
    await finish(on(6));
    expect((await today(on(7)))[0]).toBe(on(7));
    expect(await today(on(8))).toEqual([on(8), 'Espalda']);
    expect(await today(on(9))).toEqual([on(9), 'Pecho']);
  });

  test('el programa abre en la que toca y cada día trae su nombre', async () => {
    const { db } = await start(on(6));
    const { program, days, nextDayId } = await getProgram(db, USER, ID, new Date(`${on(8)}T18:00:00Z`));
    const next = days.find((d) => d.id === nextDayId)!;
    expect(next.title).toBe('Espalda');
    expect(program.config!.weekdays![next.day - 1]).toBe(1);
    // Las seis semanas completas, sin huecos ni repetidos.
    expect(days.map((d) => `${d.week}.${d.day}`)).toEqual(
      [1, 2, 3, 4, 5, 6].flatMap((w) => [1, 2, 3, 4, 5, 6].map((d) => `${w}.${d}`)),
    );
  });

  test('si no repartió sus días, todo sigue por orden', async () => {
    const { program, today } = await start(on(3), { dayFocus: undefined });
    expect(program.config).not.toHaveProperty('weekdays');
    expect((await today(on(3)))[0]).toBeNull();
    expect(await today(on(6))).toEqual(await today(on(3)));
  });

  test('en powerlifting también: lo pesado de cada quien, en su día', async () => {
    const { today } = await start(on(3), {
      goal: 'powerlifting', method: 'auto', daysPerWeek: 3, weekdays: [0, 2, 6],
      powerlifting: {
        maxes: { squat: 160, 'bench-press': 120, deadlift: 170 }, focus: null, stickingPoint: null,
        deadliftStyle: 'conventional', meetDate: null,
      },
      dayFocus: [{ day: 0, groups: ['pecho'] }, { day: 6, groups: ['isquiotibiales'] }],
    });
    expect((await today(on(6)))[1]).toContain('Peso muerto');
    expect((await today(on(7)))[1]).toContain('Press de banca');
  });
});
