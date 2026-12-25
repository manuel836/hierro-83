/** En qué va la competencia y cómo cambia con cada toque. Puro: todo sale de lo anotado. */
import { nearest, planAttempts } from './attempts';
import { apart, attemptAt, minutesOf, warmupSets } from './clock';
import { leastFor } from './next';
import {
  LIFTS, type Attempt, type Feel, type Lift, type LiftDay, type Meet, type Style, type Three,
} from './types';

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

/**
 * Otros intentos, sin perder en qué serie de calentamiento va: con otra apertura pueden ser más o
 * menos. La que sigue se reconoce por sus minutos; si ya había terminado, sigue terminado.
 */
export function replan(lift: Lift, day: LiftDay, plan: Three): LiftDay {
  const left = warmupSets(lift, day.plan[0])[day.warm]?.before ?? 0;
  return { ...day, plan, warm: warmupSets(lift, plan[0]).filter(({ before }) => before > left).length };
}

const put = (meet: Meet, lift: Lift, change: Partial<LiftDay>): Meet => ({
  ...meet,
  lifts: { ...meet.lifts, [lift]: { ...meet.lifts[lift]!, ...change } },
});

/** Válido o nulo. Las horas no se mueven solas: quizá lo anotó tarde (offSchedule). */
export function mark(meet: Meet, good: boolean, now: Date): Meet {
  const stage = stageOf(meet);
  if (stage.name !== 'lift') return meet;
  const { lift, kg } = stage;
  const { attempts } = meet.lifts[lift]!;
  return put(meet, lift, {
    attempts: [...attempts, { kg, good, feel: null, at: now.toISOString() }],
    asked: null,
  });
}

/** Cambia el último intento anotado de ese levantamiento. */
function onLast(meet: Meet, lift: Lift, change: Partial<Attempt>): Meet {
  const { attempts } = meet.lifts[lift]!;
  return put(meet, lift, { attempts: attempts.map((one, i) => (i === attempts.length - 1 ? { ...one, ...change } : one)) });
}

export function tellFeel(meet: Meet, feel: Feel): Meet {
  const stage = stageOf(meet);
  return stage.name === 'feel' ? onLast(meet, stage.lift, { feel }) : meet;
}

/** El levantamiento del último intento que anotó. */
const lastLift = (meet: Meet): Lift | undefined =>
  contested(meet).findLast((lift) => meet.lifts[lift]!.attempts.length > 0);

/** Menos que esto cabe en el cálculo. */
const WORTH_MIN = 5;

/**
 * Anotó el último intento a una hora que no cuadra: van tarde (o antes, en negativo), o lo apuntó
 * después. Solo la persona lo sabe, y moverlas sin preguntar la haría llegar tarde al que sigue.
 */
export function offSchedule(meet: Meet): { minutes: number; noted: number; due: number } | null {
  const lift = lastLift(meet);
  if (!lift) return null;
  const { attempts } = meet.lifts[lift]!;
  const { at, timed } = attempts.at(-1)!;
  if (timed) return null;
  const noted = minutesOf(new Date(at));
  const due = attemptAt(meet.clock, contested(meet).indexOf(lift), attempts.length);
  const minutes = apart(due, noted);
  return minutes === null || Math.abs(minutes) < WORTH_MIN ? null : { minutes, noted, due };
}

/** Mueve las horas que faltan y ya no pregunta por ese intento. */
function retime(meet: Meet, minutes: number, change: Partial<Attempt> = {}): Meet {
  const lift = lastLift(meet);
  const next = lift ? onLast(meet, lift, { timed: true, ...change }) : meet;
  return { ...next, clock: { ...meet.clock, late: meet.clock.late + minutes } };
}

/** Sí van así. */
export function agree(meet: Meet): Meet {
  const minutes = offSchedule(meet)?.minutes;
  return minutes === undefined ? meet : retime(meet, minutes, { moved: minutes });
}

/** `minutes`: lo que las corrige a mano; 0, así están bien. */
export const shift = (meet: Meet, minutes: number): Meet => retime(meet, minutes);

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
  const before = put(meet, lift, { attempts: attempts.slice(0, -1), asked: attempts.length > 1 ? last!.kg : null });
  // Las horas que se movieron por ese intento regresan con él.
  return { ...before, clock: { ...meet.clock, late: meet.clock.late - (last!.moved ?? 0) } };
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
