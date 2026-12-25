/**
 * Qué tan seguido se equivoca la regla de las metas. Personas inventadas con fuerza conocida: suben, se
 * estancan, se enferman o acaban de competir; con días buenos y malos, reservas mal calculadas y series
 * sin anotar. La semilla es fija: siempre da lo mismo. Si cambias lib/goals/progress.ts, mira aquí si
 * mejora o empeora; las cifras completas están en docs/evidencia-metas.md.
 */
import { expect, test } from 'vitest';
import { viewGoal } from '../lib/goals/progress';
import type { GoalState } from '../lib/goals/types';
import { addDays } from '../lib/stats/calendar';
import type { LiftSet } from '../lib/stats/powerlifting';

const PEOPLE = 600;
const DAY0 = '2027-01-01';

function dice(seed: number) {
  let now = seed;
  const roll = () => (now = (now * 1664525 + 1013904223) % 4294967296) / 4294967296;
  const pick = <T,>(options: readonly T[]) => options[Math.floor(roll() * options.length)];
  /** Campana. */
  const around = (mean: number, sd: number) =>
    mean + sd * Math.sqrt(-2 * Math.log(1 - roll())) * Math.cos(2 * Math.PI * roll());
  return { roll, pick, around };
}
type Dice = ReturnType<typeof dice>;

/** Su fuerza real cada día; el 0 es cuando pone la meta. */
function strength({ roll, pick }: Dice, days: number, gain: number): (day: number) => number {
  const kind = pick(['sube', 'sube de más', 'igual', 'cae', 'cae y vuelve', 'viene de competir']);
  const base = 100 + roll() * 120;
  const hit = roll() * days * 0.8;
  const loss = 0.08 + roll() * 0.15;
  const part = (from: number, length: number) => Math.min(1, Math.max(0, from / length));
  return (day) => {
    const up = day > 0 ? gain * (day / days) : day * 0.0003;
    const change = {
      sube: up * 0.8,
      'sube de más': up * 1.3,
      igual: 0,
      cae: up * 0.5 - loss * part(day - hit, 14),
      'cae y vuelve': up * 0.6 - loss * Math.max(0, part(day - hit, 10) - Math.max(0, (day - hit - 20) / 40)),
      'viene de competir': day < -40 ? 0 : Math.max(0, up) - loss * 0.6,
    }[kind]!;
    return base * (1 + change);
  };
}

/** Lo que entrenó, desde 17 semanas antes de ponerla. */
function training({ roll, pick, around }: Dice, days: number, real: (day: number) => number): LiftSet[] {
  /** Unos aguantan más repeticiones que otros con el mismo porcentaje. */
  const endurance = Math.max(0.6, around(1, 0.15));
  const often = pick([1, 2, 2, 3]);
  const logs = pick([0, 0.4, 0.8, 1]);
  const style = pick(['pesado', 'mixto', 'volumen', 'ligero']);
  const sets: LiftSet[] = [];
  for (let day = -119; day <= days; day += 1) {
    const weekday = (day + 700) % 7;
    if (weekday % 2 || weekday >= often * 2 || roll() < 0.12) continue;
    // Un máximo cambia unos 3 % según el día (Grgic 2020).
    const today = real(day) * around(1, 0.03);
    const heavy = style === 'pesado' || (style === 'mixto' && roll() < 0.5);
    const wantReps = pick(heavy ? [1, 2, 3, 3, 4, 5] : style === 'ligero' ? [3, 5, 8] : [5, 6, 8, 10]);
    const wantRir = pick(style === 'ligero' ? [4, 5, 6] : [0, 1, 1, 2, 2, 3]);
    // Elige el peso por la fuerza que tenía hace dos semanas.
    const reach = 1 + (wantReps + wantRir - 1) / endurance;
    const weightKg = Math.max(20, Math.round((real(day - 14) * (37 - reach)) / 36 / 2.5) * 2.5);
    for (let nth = 0; nth < 4; nth += 1) {
      const could = 37 - (36 * weightKg) / (today * (1 - nth * 0.012));
      const most = Math.floor(could <= 1 ? could : 1 + (could - 1) * endurance);
      if (most < 1) break;
      const reps = Math.min(wantReps, most);
      const left = most - reps;
      const failed = left === 0 && roll() < 0.5;
      const notes = roll() < logs;
      // La gente cree que le queda una menos de las que le quedan (Halperin 2022).
      const felt = left === 0 ? 0 : Math.max(0, Math.round(left - Math.max(0, around(0.95, 1))));
      const asked = reps >= wantReps ? wantRir : null;
      const rir = notes ? Math.min(10, felt) : failed ? 0 : asked;
      sets.push({ lift: 'squat', date: addDays(DAY0, day), weightKg, reps, rir, assumed: !notes && !failed && rir !== null, nth });
    }
  }
  return sets;
}

test('se equivoca poco: ni la manda a un máximo que no da, ni le dice que va abajo si va bien', () => {
  const seen: { state: GoalState; ofTarget: number; ofLine: number }[] = [];
  for (let person = 1; person <= PEOPLE; person += 1) {
    const luck = dice(person * 7919);
    const days = 7 * (10 + Math.floor(luck.roll() * 17));
    const gain = 0.02 + luck.roll() * 0.08;
    const real = strength(luck, days, gain);
    const sets = training(luck, days, real);
    const goal = { lift: 'squat' as const, setOn: DAY0, dueOn: addDays(DAY0, days) };
    const { start } = viewGoal({ ...goal, targetKg: 1 }, sets, DAY0);
    if (!start) continue;
    const targetKg = Math.ceil((start.kg * (1 + gain)) / 2.5) * 2.5;
    for (let day = 5; day <= days; day += 7) {
      const { state, expectedKg } = viewGoal({ ...goal, targetKg }, sets, addDays(DAY0, day));
      if (expectedKg !== null) seen.push({ state, ofTarget: real(day) / targetKg, ofLine: real(day) / expectedKg });
    }
  }
  /** De 100 veces que dijo eso, cuántas se equivocó. */
  const wrong = (state: GoalState, isWrong: (one: (typeof seen)[number]) => boolean) => {
    const said = seen.filter((one) => one.state === state);
    expect(said.length, state).toBeGreaterThan(100);
    return (100 * said.filter(isWrong).length) / said.length;
  };
  // Lo único que puede lastimar: mandarla sin que tenga la fuerza.
  expect(wrong('ready', ({ ofTarget }) => ofTarget < 0.95)).toBeLessThan(3);
  expect(wrong('ready', ({ ofTarget }) => ofTarget < 0.9)).toBeLessThan(0.5);
  expect(wrong('behind', ({ ofLine }) => ofLine >= 1)).toBeLessThan(7);
  expect(wrong('ontrack', ({ ofLine }) => ofLine < 0.95)).toBeLessThan(12);
  expect(wrong('ontrack', ({ ofLine }) => ofLine < 0.9)).toBeLessThan(4);
  // Y no se vale callarse siempre.
  const unsure = seen.filter(({ state }) => state === 'unproven').length / seen.length;
  expect(unsure).toBeLessThan(0.45);
}, 20_000);
