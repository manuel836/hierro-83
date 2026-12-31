/**
 * Lo que la pantalla del entreno propone y cuenta. Puro, sin red.
 */
import { num } from '../format';
import type { PlannedSet } from '../programs/types';
import { hoursText } from '../wellbeing/rest';
import { suggestNext, type SuggestInput } from './suggest';
import { tuneLoad, type Choice } from './today-load';

export interface Prefill {
  /** null: sin historial, la persona elige el peso. */
  weightKg: number | null;
  reps: number | null;
  /** Solo pista: el RIR se mide, no se rellena. */
  rir: number | null;
  reason: string | null;
  /** El peso lleva el cambio que aceptó hoy. */
  adjusted?: boolean;
}

type Done = {
  client_id?: string;
  weight_kg: number;
  reps: number;
  is_warmup: boolean;
  set_type?: 'normal' | 'drop' | 'failure';
  side: 'both' | 'left' | 'right';
};

export interface PrefillInput {
  planned?: PlannedSet[];
  target: SuggestInput['target'];
  /** Series de hoy del mismo ejercicio y lado. */
  today: Done[];
  /** Series de la vez anterior del mismo lado. */
  previous: SuggestInput['previous'];
  lastSet: { weightKg: number; reps: number } | null;
  equipment: string[];
  name?: string;
  bodyweight: boolean;
  /** El cambio de peso que aceptó hoy (today-load.ts). */
  adjust?: Pick<Choice, 'change' | 'kg' | 'done'> | null;
  left?: SuggestInput['left'];
  rough?: SuggestInput['rough'];
}

/** Cabe en dos renglones a 320 px: si no, movería el botón. `amrap`: las repeticiones de una serie «+». */
function movedReason(from: number, to: number, amrap: number | null): string {
  const kilos = `${num(Math.abs(to - from))} kg ${to < from ? 'menos' : 'más'}`;
  if (amrap !== null) return `${kilos}. Haz ${amrap} o más.`;
  return `${kilos}: vienes ${to < from ? 'lento' : 'fuerte'}.`;
}

function chooseWeight(reps: number, rir: number | null): string {
  return rir != null
    ? `Elige un peso con el que llegues a ${reps} reps dejando ${rir} en reserva`
    : `Elige un peso con el que llegues a ${reps} reps con buena técnica`;
}

/** Con qué se rellena la siguiente serie. */
export function prefillSet({
  planned = [],
  target,
  today,
  previous,
  lastSet,
  equipment,
  name,
  bodyweight,
  adjust = null,
  left,
  rough = null,
}: PrefillInput): Prefill {
  const work = today.filter((s) => !s.is_warmup);
  const next = planned[work.length];
  const rir = next?.rir ?? target.rir ?? null;

  if (next && next.weightKg != null) {
    // Lo que decidió con su video de hoy manda sobre la noche.
    const tired = rough !== null && !adjust && !next.deload ? `dormiste ${hoursText(rough)}` : null;
    const kg = tuneLoad(next.weightKg, adjust?.change ?? 0);
    if (kg !== next.weightKg) {
      const reason = movedReason(next.weightKg, kg, next.amrap ? next.reps : null);
      return { weightKg: kg, reps: next.reps, rir, reason, adjusted: true };
    }
    return {
      weightKg: next.weightKg,
      reps: next.reps,
      rir,
      reason: next.amrap
        ? tired
          ? `Haz ${next.reps} o más, pero deja una en reserva: ${tired}.`
          : `Haz ${next.reps} o más: todas las repeticiones buenas que puedas.`
        : tired
          ? `Si pesa de más, baja un poco: ${tired}.`
          : 'Es lo que marca tu programa.',
    };
  }

  // Un dropset baja el peso a propósito: no marca la serie que sigue.
  const last = work.filter((s) => s.set_type !== 'drop').at(-1);
  if (next?.deload) {
    const before = previous.filter((s) => s.setType !== 'drop').map((s) => s.weightKg);
    const known = [
      ...(before.length ? [Math.max(...before)] : []),
      ...(last ? [last.weight_kg] : []),
    ];
    return {
      weightKg: known.length ? Math.min(...known) : (lastSet?.weightKg ?? null),
      reps: next.reps,
      rir,
      reason: 'Semana de descarga: mismo peso, menos repeticiones',
    };
  }
  if (last) {
    // Series iguales siguen a la anterior: si volvieran al mínimo del rango, la
    // peor serie nunca lo completaría y el peso no subiría jamás.
    const before = planned[work.length - 1];
    const same = next && before?.reps === next.reps && before.repsMax === next.repsMax;
    // El cambio entra en la primera que haga después de aceptarlo; las demás siguen a esa.
    const chosen = adjust?.done.includes(last.client_id ?? '') ? adjust.kg : null;
    const moved = chosen !== null && chosen !== last.weight_kg;
    return {
      weightKg: chosen ?? last.weight_kg,
      reps: next
        ? same
          ? Math.max(next.reps, last.reps)
          : next.reps
        : last.reps,
      rir,
      ...(moved && adjust?.change
        ? { reason: movedReason(last.weight_kg, chosen, null), adjusted: true }
        : { reason: moved ? 'De vuelta a tu peso.' : 'Como tu serie anterior de hoy.' }),
    };
  }

  const range = next
    ? { repMin: next.reps, repMax: next.repsMax ?? next.reps, rir }
    : target;
  const suggestion = suggestNext({
    previous,
    target: range,
    equipment,
    name,
    bodyweight,
    left,
    // Un video que midió que viene fuerte es de hoy: manda sobre la noche.
    rough: (adjust?.change ?? 0) > 0 ? null : rough,
  });
  if (suggestion) {
    return {
      weightKg: suggestion.weightKg,
      reps: suggestion.reps,
      rir,
      reason: suggestion.reason,
    };
  }

  if (lastSet) {
    return {
      weightKg: lastSet.weightKg,
      reps: next?.reps ?? lastSet.reps,
      rir,
      reason: 'Lo mismo que la última vez.',
    };
  }

  const reps = next?.reps ?? target.repMin ?? null;
  return {
    weightKg: null,
    reps,
    rir,
    reason: reps != null && !bodyweight ? chooseWeight(reps, rir) : null,
  };
}

/** Salto de los botones de peso: las mancuernas suben de a 1 kg. */
export function weightStep(equipment: string[]): number {
  return equipment.includes('mancuernas') ? 1 : 2.5;
}

/** El texto de un campo tras pulsar − o +; nunca baja de 0. */
export function stepValue(value: string, delta: number): string {
  const current = Number(value);
  const base = Number.isFinite(current) ? current : 0;
  return String(Math.max(0, Math.round((base + delta) * 100) / 100));
}

export interface ProgressExercise {
  exercise_id: string;
  unilateral?: boolean;
  target_sets?: number | null;
  planned_sets?: PlannedSet[];
}

type Logged = Pick<Done, 'is_warmup' | 'side'> & { exercise_id: string };

/** Series hechas y previstas de un ejercicio; un par izquierda y derecha es una. */
export function exerciseProgress(exercise: ProgressExercise, sets: Logged[]) {
  const work = sets.filter(
    (s) => s.exercise_id === exercise.exercise_id && !s.is_warmup,
  );
  const count = (side: Done['side']) =>
    work.filter((s) => s.side === side).length;
  const target = exercise.planned_sets?.length || exercise.target_sets || 0;
  const pairs = (target > 0 ? Math.min : Math.max)(
    count('left'),
    count('right'),
  );
  const done = count('both') + (exercise.unilateral ? pairs : 0);
  return { done, target, complete: target > 0 && done >= target };
}

/** Avance del entreno; las series de más no cuentan dos veces. */
export function sessionProgress(exercises: ProgressExercise[], sets: Logged[]) {
  let done = 0;
  let total = 0;
  for (const exercise of exercises) {
    const progress = exerciseProgress(exercise, sets);
    done += progress.target
      ? Math.min(progress.done, progress.target)
      : progress.done;
    total += progress.target || progress.done;
  }
  return { done, total };
}
