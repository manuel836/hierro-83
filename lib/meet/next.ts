/** Qué peso pedir después de cada intento. Puro. */
import { below, nearest, oddsOfJump, oddsOfNoTotal, oddsOfRepeat, oddsOfRescue, STEP_KG } from './attempts';
import type { Lift, LiftDay, Three } from './types';

export interface Advice {
  kg: number;
  /** Lo menos que acepta el juez. */
  leastKg: number;
  /** Lo que ponen si no pide nada en el minuto. */
  defaultKg: number;
  why: string;
  /** Qué pasó con otros en ese caso; null si hubo muy pocos. */
  past: string | null;
}

/** Al segundo y al tercero, si le sobró: con saltos mayores ya no salen más (evidencia-competencia.md). */
const SPARE: Record<Lift, [number, number]> = {
  squat: [0.08, 0.06],
  bench: [0.07, 0.05],
  deadlift: [0.08, 0.06],
};
/** Si salió al límite. */
const TIGHT: [number, number] = [0.03, 0];
const MOST = 0.1;

/** El salto que tenía pensado desde ese peso. Tras un nulo puede seguir en su primer escalón. */
function plannedJump(kg: number, plan: Three): number {
  return kg < plan[1] ? plan[1] / plan[0] : plan[2] / plan[1];
}

/** Lo mínimo que se puede pedir ahora; el reglamento no deja bajar. */
export function leastFor(day: Pick<LiftDay, 'attempts'>): number {
  const last = day.attempts.at(-1);
  return last ? last.kg + (last.good ? STEP_KG : 0) : 0;
}

/** null: no hay otro intento, o falta saber cómo salió el último. */
export function advise(lift: Lift, day: LiftDay): Advice | null {
  const last = day.attempts.at(-1);
  const number = day.attempts.length + 1;
  if (!last?.feel || number > 3) return null;
  const at = (number - 2) as 0 | 1;
  const next = number as 2 | 3;
  const leastKg = leastFor(day);

  if (!last.good) {
    const some = day.attempts.some(({ good }) => good);
    return {
      kg: leastKg,
      leastKg,
      defaultKg: leastKg,
      why: some
        ? 'No se puede bajar. Ya tienes uno válido: decide si te compensa repetir o guardar fuerza.'
        : last.feel === 'technique'
          ? 'Tienes la fuerza: mismo peso, y esta vez cuida lo que te marcaron.'
          : 'No se puede bajar, y primero hay que asegurar uno válido.',
      past:
        next === 2
          ? `De 100 que fallaron el primero, ${oddsOfRepeat(lift, 2)} sacaron el segundo al repetirlo y ${oddsOfNoTotal(lift)} acabaron con tres nulos.`
          : some
            ? `De 100 que repitieron el segundo, ${oddsOfRepeat(lift, 3)} lo sacaron.`
            : `De 100 con dos nulos, ${oddsOfRescue(lift)} salvaron el tercero.`,
    };
  }

  const planned = Math.max(leastKg, nearest(last.kg * plannedJump(last.kg, day.plan)));
  const most = Math.max(leastKg, below(last.kg * (1 + MOST)));
  const kg =
    last.feel === 'easy'
      ? Math.max(planned + STEP_KG, nearest(last.kg * (1 + SPARE[lift][at])))
      : last.feel === 'hard'
        ? Math.min(planned, Math.max(leastKg, nearest(last.kg * (1 + TIGHT[at]))))
        : planned;
  const asked = Math.min(most, kg);
  const odds = oddsOfJump(lift, next, last.kg, asked);
  return {
    kg: asked,
    leastKg,
    defaultKg: leastKg,
    why:
      last.feel === 'easy'
        ? 'Te sobró: sube más que en tu plan.'
        : last.feel === 'hard'
          ? 'Salió al límite: sube poco.'
          : 'Va como esperabas: sigue tu plan.',
    past: odds === null ? null : `De 100 saltos así, ${odds} salieron válidos.`,
  };
}
