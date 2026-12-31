/** Lo que ya dicen sus datos de la semana: fuerza, comida, peso y videos. */
import { describe, expect, test } from 'vitest';
import type { NutriWeekData } from '../lib/nutriplan/types';
import { changesOf } from '../lib/planner/trends';
import type { ExerciseTrend } from '../lib/planner/types';
import { addDays } from '../lib/stats/calendar';
import type { LoggedRep, LoggedSet } from '../lib/technique/log';
import { factLines, foodOf, strengthOf, videosOf } from '../lib/weekly/facts';
import type { WeekFacts } from '../lib/weekly/types';

const TODAY = '2026-12-25';

/** Un ejercicio y su máximo estimado en cada sesión: semana, kilos y repeticiones. */
const trend = (...sessions: [week: number, max: number | null, reps?: number][]): ExerciseTrend => ({
  slug: JSON.stringify(sessions),
  name: 'X',
  sessions: sessions.map(([week, estimatedMax, reps = 5]) => ({
    week, estimatedMax, reps, rirGap: 0, completedSets: 3, plannedSets: 3, repsShort: false, lighter: false, kgShort: 0,
  })),
});
/** De la semana 2 a la 3. */
const moved = (from: number, to: number) => trend([2, from], [3, to]);

describe('la fuerza', () => {
  test('cuenta lo que se movió de verdad, solo de lo que entrenó esa semana', () => {
    const trends = [moved(100, 102), moved(100, 100.5), moved(100, 98), trend([1, 100], [2, 90]), trend([3, 100])];
    expect(changesOf(trends, 3)).toEqual({ up: 1, down: 1, known: 3 });
  });

  test('compara semana contra semana, no los dos días de la misma', () => {
    // Dos veces por semana: subió contra la pasada, y su segundo día fue igual o más ligero.
    expect(changesOf([trend([2, 100], [2, 101], [3, 104], [3, 104])], 3)).toEqual({ up: 1, down: 0, known: 1 });
    expect(changesOf([trend([2, 100], [2, 80], [3, 101], [3, 80])], 3)).toEqual({ up: 1, down: 0, known: 1 });
    // Contra la semana pasada, no contra la mejor de siempre.
    expect(changesOf([trend([1, 110], [2, 100], [3, 102])], 3)).toEqual({ up: 1, down: 0, known: 1 });
    // Si la semana 2 no lo entrenó, contra la 1.
    expect(changesOf([trend([1, 100], [3, 95])], 3)).toEqual({ up: 0, down: 1, known: 1 });
  });

  test('sin máximo o con repeticiones muy distintas no se comparan', () => {
    expect(changesOf([trend([2, null], [3, 100]), trend([2, 100], [3, null])], 3).known).toBe(0);
    expect(changesOf([trend([2, 100, 5], [3, 90, 8])], 3).known).toBe(0);
    expect(changesOf([trend([2, 100, 5], [3, 90, 7])], 3).known).toBe(1);
  });

  test('hacen falta dos ejercicios para decir cómo va', () => {
    expect(strengthOf([moved(100, 90)], 3)).toBeNull();
    expect(strengthOf([moved(100, 90), moved(100, 95)], 3)).toBe('down');
    // Uno que baja no alcanza para decir que perdió fuerza.
    expect(strengthOf([moved(100, 90), moved(100, 100)], 3)).toBe('same');
    expect(strengthOf([moved(100, 90), moved(100, 96), moved(100, 104), moved(100, 103)], 3)).toBe('same');
    expect(strengthOf([moved(100, 103), moved(100, 100)], 3)).toBe('up');
  });
});

describe('los videos', () => {
  const rep = (up: number): LoggedRep => ({
    cm: 60, up, down: 1, pause: null, drift: 2, depth: null, lean: null, mark: null,
  });
  let next = 0;
  const set = (ago: number, up: number, over: Partial<LoggedSet> = {}): LoggedSet => ({
    clientId: `v${next++}`, setClientId: null, lift: 'squat', kg: 140, day: addDays(TODAY, -ago),
    reps: [rep(up), rep(up - 0.02)], thigh: null, ...over,
  });
  const usual = [set(20, 0.5), set(16, 0.51), set(12, 0.49)];
  const from = addDays(TODAY, -6);

  test('más lento con el mismo peso, contra lo normal en ella', () => {
    expect(videosOf([...usual, set(3, 0.4)], from, {})).toEqual({ sets: 1, slower: ['squat'], faster: [] });
    expect(videosOf([...usual, set(3, 0.6)], from, {})).toEqual({ sets: 1, slower: [], faster: ['squat'] });
    expect(videosOf([...usual, set(3, 0.5)], from, {})).toEqual({ sets: 1, slower: [], faster: [] });
  });

  test('de un día cuenta la mejor serie, y de la semana el último día', () => {
    expect(videosOf([...usual, set(3, 0.5), set(3, 0.38)], from, {})!.slower).toEqual([]);
    expect(videosOf([...usual, set(4, 0.4), set(1, 0.5)], from, {})!.slower).toEqual([]);
    expect(videosOf([...usual, set(4, 0.5), set(1, 0.4)], from, {})!.slower).toEqual(['squat']);
  });

  test('sin videos de esa semana no hay nada que decir; si no se pueden comparar, tampoco inventa', () => {
    expect(videosOf(usual, from, {})).toBeNull();
    expect(videosOf([set(3, 0.4)], from, {})).toEqual({ sets: 1, slower: [], faster: [] });
    // Ligero para su máximo: la velocidad ya no dice cómo viene.
    expect(videosOf([...usual, set(3, 0.4)], from, { squat: 260 })).toEqual({ sets: 1, slower: [], faster: [] });
    expect(videosOf([...usual, set(3, 0.4, { kg: null })], from, {})).toEqual({ sets: 1, slower: [], faster: [] });
  });
});

describe('la comida y el peso', () => {
  const data = (intake: [ago: number, kcal: number][], weights: [ago: number, kg: number][] = []) =>
    ({
      today: TODAY,
      targets: { default: { kcal: 2000, proteinG: 150 } },
      intake: intake.map(([ago, kcal]) => ({ date: addDays(TODAY, -ago), kcal, proteinG: 100 })),
      weights: weights.map(([ago, weightKg]) => ({ logDate: addDays(TODAY, -ago), weightKg })),
    }) as unknown as NutriWeekData;

  test('promedia los días completos de la última semana, sin hoy', () => {
    expect(foodOf(data([[0, 9000], [1, 2000], [7, 2400], [8, 9000], [3, 900]])).food).toEqual({
      days: 3, full: 2, kcal: 2200, proteinG: 100,
    });
    expect(foodOf(data([])).food).toEqual({ days: 0, full: 0, kcal: 0, proteinG: 0 });
  });

  test('compara el promedio de una semana con el de la otra', () => {
    expect(foodOf(data([], [[0, 80], [6, 81], [7, 82], [13, 81], [14, 95]])).weight).toEqual({ weighIns: 4, changeKg: -1 });
    expect(foodOf(data([], [[2, 80]])).weight).toEqual({ weighIns: 1, changeKg: null });
  });
});

describe('en palabras', () => {
  const facts: WeekFacts = {
    training: { done: 3, planned: 4, up: 2, down: 1 },
    food: { days: 5, full: 5, kcal: 2204, proteinG: 151.4 },
    weight: { weighIns: 6, changeKg: -0.4 },
    videos: { sets: 3, slower: ['squat', 'deadlift'], faster: ['bench'] },
    sleep: null,
    water: null,
    cardio: null,
  };
  const said = (over: Partial<WeekFacts>, silent = false) =>
    factLines({ training: null, food: null, weight: null, videos: null, sleep: null, water: null, cardio: null, ...over }, silent).map((line) => line.text);

  test('una línea por dato', () => {
    expect(factLines(facts, false)).toEqual([
      { id: 'training', text: 'Hiciste 3 de 4 entrenos. Tu fuerza subió en 2 ejercicios y bajó en 1 ejercicio.' },
      { id: 'food', text: '5 días anotados: 2,204\u00a0kcal y 151\u00a0g de proteína en promedio.' },
      { id: 'weight', text: '6 pesajes en 2 semanas: tu promedio bajó 0.4\u00a0kg.' },
      { id: 'videos', text: 'En tus videos, la barra subió más lento en sentadilla y peso muerto y más rápido en press de banca.' },
    ]);
    expect(said({})).toEqual([]);
  });

  test('el cardio va justo después del entreno', () => {
    const lines = factLines({ ...facts, cardio: { sessions: 2, minutes: 75, counted: 60 } }, false);
    expect(lines.map(({ id }) => id)).toEqual(['training', 'cardio', 'food', 'weight', 'videos']);
    expect(lines[1].text).toBe('Hiciste 75\u00a0min de cardio en 2 sesiones.');
  });

  test('uno, ninguno y sin cambios se dicen bien', () => {
    expect(said({ training: { done: 1, planned: 1, up: 0, down: 0 } })).toEqual(['Hiciste 1 de 1 entreno.']);
    expect(said({ food: { days: 0, full: 0, kcal: 0, proteinG: 0 } })).toEqual(['Sin días de comida anotados.']);
    expect(said({ weight: { weighIns: 0, changeKg: null } })).toEqual(['Sin pesajes en 2 semanas.']);
    expect(said({ weight: { weighIns: 1, changeKg: null } })).toEqual(['1 pesaje en 2 semanas.']);
    expect(said({ weight: { weighIns: 4, changeKg: 0 } })).toEqual(['4 pesajes en 2 semanas: tu promedio casi no cambió.']);
    expect(said({ videos: { sets: 1, slower: [], faster: [] } })).toEqual(['1 serie en video: nada fuera de lo normal.']);
  });

  test('si anotó poco lo dice, en vez de decir que no anotó', () => {
    expect(said({ food: { days: 7, full: 0, kcal: 0, proteinG: 0 } })).toEqual(['7 días anotados, muy por debajo de tu meta.']);
    expect(said({ food: { days: 6, full: 4, kcal: 2000, proteinG: 150 } })).toEqual([
      '4 días completos y 2 a medias: 2,000\u00a0kcal y 150\u00a0g de proteína en promedio.',
    ]);
    expect(said({ food: { days: 7, full: 0, kcal: 0, proteinG: 0 } }, true)).toEqual(['7 días anotados.']);
  });

  test('comiendo por porciones no sale ni una caloría', () => {
    expect(said(facts, true).join(' ')).not.toMatch(/kcal|calor|proteína/i);
    expect(said({ food: facts.food }, true)).toEqual(['5 días anotados.']);
  });
});
