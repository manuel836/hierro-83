/** Aplica las sugerencias aceptadas a los días que faltan. Puro, no muta. */
import type { MuscleGroup } from '../exercises/muscles';
import { BAR_KG, mergeExercises, roundLoad } from '../programs/catalog';
import type {
  MainLift,
  PlannedSet,
  PrescribedExercise,
} from '../programs/types';
import { liftOf } from './pool';
import type { Suggestion } from './types';

export interface PlanDay {
  week: number;
  day: number;
  exercises: PrescribedExercise[];
}

export interface ApplyContext {
  trainingMaxBefore: Partial<Record<MainLift, number>>;
  trainingMaxAfter: Partial<Record<MainLift, number>>;
  roundTo: number;
  /** Músculos directos por slug; sin esto los cambios de series no se aplican. */
  directGroups?: Record<string, MuscleGroup[]>;
  /** La semana actual ya fue de descarga. */
  secondDeload?: boolean;
}

const MIN_SETS = 1;
const MAX_SETS = 6;

/** Como roundLoad, pero sin subir a 20 kg lo que ya pesaba menos que la barra. */
function scale(kg: number, factor: number, roundTo: number): number {
  if (kg >= BAR_KG) return roundLoad(kg * factor, roundTo);
  return Math.round((kg * factor) / roundTo) * roundTo;
}

function changeLoad(
  exercise: PrescribedExercise,
  percent: number,
  roundTo: number,
): void {
  let changed = false;
  for (const set of exercise.sets) {
    if (set.weightKg === null) continue;
    const next = scale(set.weightKg, 1 + percent / 100, roundTo);
    const moved = percent > 0 ? next > set.weightKg : next < set.weightKg;
    if (moved && next > 0) {
      set.weightKg = next;
      changed = true;
    }
  }
  if (changed) return;
  const note = `Prueba con ~${Math.abs(percent)} % ${percent > 0 ? 'más' : 'menos'}.`;
  exercise.notes = [exercise.notes, note].filter(Boolean).join(' ');
}

/** Reparte el delta semanal de un grupo, una serie cada vez. */
function changeSets(
  week: PlanDay[],
  group: MuscleGroup,
  delta: number,
  directGroups: Record<string, MuscleGroup[]>,
): void {
  const slots = week.flatMap((day, d) =>
    day.exercises
      .filter((e) => directGroups[e.slug]?.includes(group))
      .map((exercise) => ({ exercise, d })),
  );
  const moved = week.map(() => 0);
  const adding = delta > 0;
  for (let i = 0; i < Math.abs(delta); i += 1) {
    const slot = slots
      .filter(({ exercise: { sets } }) =>
        adding
          ? sets.length > 0 && sets.length < MAX_SETS
          : sets.length > MIN_SETS,
      )
      .sort(
        (a, b) =>
          moved[a.d] - moved[b.d] ||
          (adding ? 1 : -1) *
            (a.exercise.sets.length - b.exercise.sets.length),
      )[0];
    if (!slot) return;
    moved[slot.d] += 1;
    const { sets } = slot.exercise;
    let index = sets.length - 1;
    while (index > 0 && sets[index].amrap) index -= 1;
    if (adding) {
      const copy: PlannedSet = { ...sets[index] };
      delete copy.amrap;
      sets.splice(index + 1, 0, copy);
    } else {
      sets.splice(index, 1);
    }
  }
}

function deloadDay(day: PlanDay, second: boolean, roundTo: number): void {
  for (const exercise of day.exercises) {
    exercise.sets = exercise.sets.slice(0, Math.ceil(exercise.sets.length / 2));
    for (const set of exercise.sets) {
      delete set.amrap;
      if (set.rir != null) set.rir += 2;
      if (second && set.weightKg !== null) {
        set.weightKg = scale(set.weightKg, 0.9, roundTo);
        if (set.pct != null) set.pct = Math.round(set.pct * 0.9 * 10) / 10;
      }
    }
  }
}

/**
 * Los días recibidos son los que faltan: la semana más baja es la
 * siguiente, y la única que toca la descarga. 'days', 'consult' y 'keep'
 * no cambian días.
 */
export function applySuggestions(
  days: PlanDay[],
  accepted: Suggestion[],
  context: ApplyContext,
): PlanDay[] {
  const { roundTo, directGroups = {} } = context;
  const out: PlanDay[] = days.map((day) => ({
    ...day,
    exercises: day.exercises.map((e) => ({
      ...e,
      sets: e.sets.map((s) => ({ ...s })),
    })),
  }));

  for (const s of accepted) {
    if (s.kind !== 'swap') continue;
    for (const day of out) {
      const collides = day.exercises.some((e) => e.slug === s.toSlug);
      for (const exercise of day.exercises) {
        if (exercise.slug !== s.slug) continue;
        exercise.slug = s.toSlug;
        exercise.name = s.toName;
        delete exercise.notes;
        exercise.sets = exercise.sets.map((set) => ({
          ...set,
          weightKg: null,
          pct: null,
          rir: set.rir ?? 2,
        }));
      }
      if (collides) day.exercises = mergeExercises(day.exercises);
    }
  }

  for (const s of accepted) {
    if (s.kind === 'load') {
      for (const day of out) {
        for (const exercise of day.exercises) {
          if (exercise.slug === s.slug) changeLoad(exercise, s.percent, roundTo);
        }
      }
    } else if (s.kind === 'max') {
      const max = context.trainingMaxAfter[s.lift] ?? s.toKg;
      if (max === context.trainingMaxBefore[s.lift]) continue;
      for (const day of out) {
        for (const exercise of day.exercises) {
          if (liftOf(exercise.slug) !== s.lift) continue;
          for (const set of exercise.sets) {
            if (set.pct != null) {
              set.weightKg = roundLoad((max * set.pct) / 100, roundTo);
            }
          }
        }
      }
    }
  }

  const weeks = [...new Set(out.map((d) => d.week))];
  for (const s of accepted) {
    if (s.kind !== 'sets') continue;
    for (const week of weeks) {
      changeSets(
        out.filter((d) => d.week === week),
        s.group,
        s.delta,
        directGroups,
      );
    }
  }

  if (accepted.some((s) => s.kind === 'deload')) {
    const next = Math.min(...weeks);
    for (const day of out) {
      if (day.week === next) {
        deloadDay(day, context.secondDeload ?? false, roundTo);
      }
    }
  }
  return out;
}
