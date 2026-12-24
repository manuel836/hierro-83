/** Cómo cambian los máximos al cerrar un ciclo. Puro, sin red. */
import {
  LIFT_INCREMENT,
  type ProgramDefinition,
} from './catalog';
import { MAIN_LIFTS, type MainLift, type PrescribedExercise, type ProgramConfig } from './types';

export type Maxes = Partial<Record<MainLift, number>>;

/** true: llegó; false: no llegó; null: sin datos. */
export type CycleResult = boolean | null;

export interface MaxProposal {
  lift: MainLift;
  current: number;
  proposed: number;
  reason: string;
}

/** La serie que decide si un levantamiento llegó en un ciclo. */
export interface TestSet {
  lift: MainLift;
  cycle: number;
  dayId: string;
  weightKg: number;
  reps: number;
}

/** Máximos con los que terminó el programa (5/3/1 los sube dentro). */
export function finalMaxes(
  definition: ProgramDefinition,
  config: ProgramConfig,
): Maxes {
  const steps = definition.weeks / definition.cycleWeeks - 1;
  const out: Maxes = {};
  for (const lift of definition.lifts) {
    const max = config.trainingMax[lift];
    if (max) out[lift] = max + steps * LIFT_INCREMENT[lift];
  }
  return out;
}

/**
 * Por ciclo y levantamiento: la serie «+» más pesada o, si el programa
 * no tiene, la serie más pesada. En empate gana la última semana.
 */
export function testSets(
  days: Array<{ id: string; week: number; day: number; prescription: PrescribedExercise[] }>,
  cycleWeeks: number,
): TestSet[] {
  const best = new Map<string, TestSet & { amrap: boolean }>();
  const ordered = [...days].sort((a, b) => a.week - b.week || a.day - b.day);
  for (const day of ordered) {
    const cycle = Math.ceil(day.week / cycleWeeks);
    for (const exercise of day.prescription) {
      const lift = MAIN_LIFTS.find((l) => l === exercise.slug);
      if (!lift) continue;
      for (const set of exercise.sets) {
        if (set.weightKg == null) continue;
        const key = `${cycle}:${lift}`;
        const amrap = Boolean(set.amrap);
        const found = best.get(key);
        const wins =
          !found ||
          (amrap && !found.amrap) ||
          (amrap === found.amrap && set.weightKg >= found.weightKg);
        if (!wins) continue;
        best.set(key, {
          lift,
          cycle,
          dayId: day.id,
          weightKg: set.weightKg,
          reps: set.reps,
          amrap,
        });
      }
    }
  }
  return [...best.values()]
    .map(({ lift, cycle, dayId, weightKg, reps }) => ({ lift, cycle, dayId, weightKg, reps }))
    .sort((a, b) => a.cycle - b.cycle);
}

/** `results` va del ciclo más antiguo al más reciente. */
export function nextMaxes(
  current: Maxes,
  results: Partial<Record<MainLift, CycleResult[]>>,
): MaxProposal[] {
  return MAIN_LIFTS.flatMap((lift) => {
    const max = current[lift];
    if (!max) return [];
    const history = results[lift] ?? [];
    const last = history[history.length - 1] ?? null;
    const keep = (reason: string) => [
      { lift, current: max, proposed: max, reason },
    ];
    if (last === null) {
      return keep('Sin datos de la serie más pesada: se mantiene.');
    }
    if (!last) {
      return keep(
        history[history.length - 2] === false
          ? 'Dos ciclos seguidos sin llegar: se mantiene. Considera bajarlo un 10 % antes de empezar.'
          : 'No llegaste a las repeticiones de la serie más pesada: se mantiene.',
      );
    }
    const step = LIFT_INCREMENT[lift];
    return [
      {
        lift,
        current: max,
        proposed: max + step,
        reason: `Completaste la serie más pesada: sube ${step} kg.`,
      },
    ];
  });
}
