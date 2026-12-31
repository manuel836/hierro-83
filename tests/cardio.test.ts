/** Lo que dice el cardio anotado: la semana, lo que ya no se parece al plan y los días de pierna. */
import { describe, expect, test } from 'vitest';
import {
  cardioLine,
  detailOf,
  driftOf,
  heavyCardio,
  lastWeek,
  legDay,
  loadsLegs,
  weekOf,
  type CardioLog,
} from '../lib/cardio/cardio';
import { addDays } from '../lib/stats/calendar';

/** Viernes. */
const TODAY = '2026-12-25';
const ago = (days: number) => addDays(TODAY, -days);
const log = (day: string, minutes = 30, effort: CardioLog['effort'] = 'medium'): CardioLog => ({
  id: `${day}-${minutes}-${effort}`, day, kind: 'bici', minutes, effort, km: null, at: '2026-12-25T18:00:00.000Z',
});
/** Lo mismo en cada una de las semanas dadas; la 0 es la más vieja de las cuatro. */
const inWeeks = (weeks: number[], minutes: number) => weeks.map((week) => log(ago(28 - 7 * week), minutes));

describe('la semana', () => {
  test('va de lunes a domingo; lo suave no suma y lo fuerte vale doble', () => {
    const logs = [
      log('2026-12-20', 100),
      log('2026-12-21', 30, 'easy'),
      log('2026-12-23', 20, 'medium'),
      log('2026-12-27', 10, 'hard'),
      log('2026-12-28', 100),
    ];
    expect(weekOf(logs, TODAY)).toEqual({ sessions: 3, minutes: 60, counted: 40 });
    expect(weekOf([], TODAY)).toEqual({ sessions: 0, minutes: 0, counted: 0 });
  });

  test('para la revisión son los últimos 7 días, con hoy; sin cardio no hay renglón', () => {
    expect(lastWeek([log(ago(0), 20), log(ago(6), 25), log(ago(7), 100), log(ago(-1), 100)], TODAY))
      .toMatchObject({ sessions: 2, minutes: 45 });
    expect(lastWeek([log(ago(7))], TODAY)).toBeNull();
    expect(cardioLine({ sessions: 1, minutes: 30, counted: 30 })).toBe('Hiciste 30\u00a0min de cardio en 1 sesión.');
  });
});

describe('contra lo que contestó en su plan', () => {
  const STARTED = ago(60);

  test('un plan de hace menos de 4 semanas es más nuevo que el promedio', () => {
    const logs = inWeeks([0, 1, 2, 3], 120);
    expect(driftOf(logs, 'none', ago(27), TODAY)).toBeNull();
    expect(driftOf(logs, 'none', ago(28), TODAY)).not.toBeNull();
  });

  test('para decir «más» pide tres semanas anotadas', () => {
    expect(driftOf(inWeeks([0, 1], 300), 'none', STARTED, TODAY)).toBeNull();
    expect(driftOf(inWeeks([0, 1, 3], 120), 'none', STARTED, TODAY)).toEqual({ hours: 1.5, level: 'light', more: true });
  });

  test('para decir «menos» pide las cuatro', () => {
    expect(driftOf(inWeeks([0, 1, 2], 30), 'high', STARTED, TODAY)).toBeNull();
    expect(driftOf(inWeeks([0, 1, 2, 3], 30), 'high', STARTED, TODAY)).toEqual({ hours: 0.5, level: 'none', more: false });
    expect(driftOf([], 'high', STARTED, TODAY)).toBeNull();
  });

  test('pasar de medio a más de 10 horas sale como extremo', () => {
    expect(driftOf(inWeeks([0, 1, 2, 3], 660), 'medium', STARTED, TODAY)).toEqual({ hours: 11, level: 'extreme', more: true });
  });

  test('parecido a lo que dijo no propone nada', () => {
    expect(driftOf(inWeeks([0, 1, 2, 3], 210), 'medium', STARTED, TODAY)).toBeNull();
  });

  test('hoy y lo de antes de las 4 semanas no cuentan', () => {
    expect(driftOf([log(TODAY, 600), log(ago(29), 600), ...inWeeks([0, 1], 120)], 'none', STARTED, TODAY)).toBeNull();
  });
});

test('las caminatas ya van en los pasos del plan', () => {
  const walks = inWeeks([0, 1, 2, 3], 660).map((one) => ({ ...one, kind: 'caminata' as const }));
  expect(driftOf(walks, 'none', ago(60), TODAY)).toBeNull();
  expect(driftOf(walks, 'high', ago(60), TODAY)).toBeNull();
  expect(heavyCardio(walks, TODAY)).toBe(false);
});

test('mucho cardio: más de 10 horas en al menos tres semanas', () => {
  expect(heavyCardio(inWeeks([0, 1, 2, 3], 600), TODAY)).toBe(false);
  expect(heavyCardio(inWeeks([0, 1, 2, 3], 610), TODAY)).toBe(true);
  expect(heavyCardio(inWeeks([0, 1], 3000), TODAY)).toBe(false);
});

describe('la pierna de hoy', () => {
  const day = (slug: string, status = 'pending') => ({ id: 'd', status, prescription: [{ slug }] });
  const of = (nextDay: ReturnType<typeof day> | null, nextOn: string | null, doneToday?: { on: string; legs: boolean }, finished = false) =>
    legDay({ nextDay, nextOn, doneToday }, TODAY, () => finished);
  test('falta, ya la hizo o no toca', () => {
    expect(legDay(null, TODAY, () => false)).toBeNull();
    expect(of(day('squat'), TODAY)).toBe('ahead');
    expect(of(day('squat'), null)).toBe('ahead');
    expect(of(day('squat'), ago(-1))).toBeNull();
    expect(of(day('bench-press'), TODAY)).toBeNull();
    expect(of(day('squat', 'in_progress'), ago(1))).toBe('ahead');
    expect(of(day('squat'), TODAY, undefined, true)).toBe('done');
    expect(of(day('bench-press'), ago(-1), { on: TODAY, legs: true })).toBe('done');
    // Por orden: la siguiente es de otro día. Una copia de ayer no cuenta.
    expect(of(day('squat'), null, { on: TODAY, legs: false })).toBeNull();
    expect(of(day('squat'), null, { on: ago(1), legs: true })).toBe('ahead');
  });
});

test('separar el cardio se sugiere con sentadilla, peso muerto o prensa', () => {
  const has = (...slugs: string[]) => loadsLegs(slugs.map((slug) => ({ slug })));
  for (const slug of ['squat', 'front-squat', 'romanian-deadlift', 'leg-press']) expect(has(slug)).toBe(true);
  expect(has('bench-press', 'leg-extension')).toBe(false);
  expect(has()).toBe(false);
});

test('el detalle dice la distancia solo si la anotó', () => {
  expect(detailOf(log(TODAY))).toBe('30\u00a0min · Medio');
  expect(detailOf({ ...log(TODAY), km: 5 })).toBe('30\u00a0min · Medio · 5\u00a0km');
});
