/** En qué va la competencia y cómo cambia con cada toque. Puro: todo sale de lo anotado. */
import { nearest, planAttempts } from './attempts';
import { attemptAt, minutesOf, resync } from './clock';
import { leastFor } from './next';
import { LIFTS, type Feel, type Lift, type LiftDay, type Meet, type Style } from './types';

export type Stage =
  /** Le toca levantar ese peso. */
  | { name: 'lift'; lift: Lift; number: 1 | 2 | 3; kg: number }
  /** Falta decir cómo salió. */
  | { name: 'feel'; lift: Lift; number: 1 | 2 | 3 }
  /** Falta pedir el que sigue. */
  | { name: 'ask'; lift: Lift; number: 2 | 3 }
  | { name: 'end' };

export const contested = (meet: Meet): Lift[] => LIFTS.filter((lift) => meet.lifts[lift]);
export const isOver = (day: LiftDay) => day.over || day.attempts.length === 3;

export function stageOf(meet: Meet): Stage {
  for (const lift of contested(meet)) {
    const day = meet.lifts[lift]!;
    if (isOver(day)) continue;
    const last = day.attempts.at(-1);
    const number = (day.attempts.length + 1) as 1 | 2 | 3;
    if (!last) return { name: 'lift', lift, number, kg: day.plan[0] };
    if (last.feel === null) return { name: 'feel', lift, number: (number - 1) as 1 | 2 | 3 };
    if (day.asked === null) return { name: 'ask', lift, number: number as 2 | 3 };
    return { name: 'lift', lift, number, kg: day.asked };
  }
  return { name: 'end' };
}

export const freshDay = (bestKg: number, style: Style): LiftDay => ({
  bestKg,
  plan: planAttempts(bestKg, style),
  attempts: [],
  asked: null,
  over: false,
  warm: 0,
});

const put = (meet: Meet, lift: Lift, change: Partial<LiftDay>): Meet => ({
  ...meet,
  lifts: { ...meet.lifts, [lift]: { ...meet.lifts[lift]!, ...change } },
});

/** Válido o nulo. Corrige las horas que faltan. */
export function mark(meet: Meet, good: boolean, now: Date): Meet {
  const stage = stageOf(meet);
  if (stage.name !== 'lift') return meet;
  const { lift, number, kg } = stage;
  const { attempts } = meet.lifts[lift]!;
  const next = put(meet, lift, {
    attempts: [...attempts, { kg, good, feel: null, at: now.toISOString() }],
    asked: null,
  });
  return { ...next, clock: resync(meet.clock, contested(meet).indexOf(lift), number, minutesOf(now)) };
}

export function tellFeel(meet: Meet, feel: Feel): Meet {
  const stage = stageOf(meet);
  if (stage.name !== 'feel') return meet;
  const { attempts } = meet.lifts[stage.lift]!;
  return put(meet, stage.lift, { attempts: attempts.map((one, i) => (i === attempts.length - 1 ? { ...one, feel } : one)) });
}

/** Nunca menos de lo que acepta el juez. */
export function ask(meet: Meet, kg: number): Meet {
  const stage = stageOf(meet);
  if (stage.name !== 'ask') return meet;
  return put(meet, stage.lift, { asked: Math.max(leastFor(meet.lifts[stage.lift]!), nearest(kg)) });
}

/** No hace más intentos en este levantamiento. */
export function stopLift(meet: Meet): Meet {
  const stage = stageOf(meet);
  return stage.name === 'end' ? meet : put(meet, stage.lift, { over: true });
}

/** Quita lo último que anotó. La misma referencia si no hay nada. */
export function undo(meet: Meet): Meet {
  const lift = contested(meet).findLast((one) => meet.lifts[one]!.attempts.length > 0 || meet.lifts[one]!.over);
  if (!lift) return meet;
  const { attempts, over, asked } = meet.lifts[lift]!;
  const last = attempts.at(-1);
  if (over) return put(meet, lift, { over: false });
  if (asked !== null) return put(meet, lift, { asked: null });
  if (last!.feel !== null) {
    return put(meet, lift, { attempts: attempts.map((one) => (one === last ? { ...one, feel: null } : one)) });
  }
  return put(meet, lift, { attempts: attempts.slice(0, -1), asked: attempts.length > 1 ? last!.kg : null });
}

export interface Tally {
  best: Partial<Record<Lift, number>>;
  /** null mientras falte algún levantamiento, o si en uno no hubo ninguno válido. */
  totalKg: number | null;
  /** Ya no puede tener total. */
  noTotal: Lift[];
}

export function tally(meet: Meet): Tally {
  const best: Tally['best'] = {};
  const noTotal: Lift[] = [];
  for (const lift of contested(meet)) {
    const day = meet.lifts[lift]!;
    const good = day.attempts.filter((one) => one.good).map(({ kg }) => kg);
    if (good.length) best[lift] = Math.max(...good);
    else if (isOver(day)) noTotal.push(lift);
  }
  const all = contested(meet).map((lift) => best[lift]);
  return {
    best,
    noTotal,
    totalKg: all.length && all.every((kg) => kg !== undefined) ? all.reduce<number>((sum, kg) => sum + kg!, 0) : null,
  };
}

/** Minutos desde la medianoche del intento que sigue de ese levantamiento. */
export const nextAt = (meet: Meet, lift: Lift): number =>
  attemptAt(meet.clock, contested(meet).indexOf(lift), Math.min(3, meet.lifts[lift]!.attempts.length + 1));
