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

/** Con esto empieza la nota de ajuste; va siempre al final de las notas. */
export const LOAD_NOTE_PREFIX = 'Ajuste de carga: ';
export const DELOAD_NOTE = 'Usa el mismo peso de la semana pasada';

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
  /** Series de la semana más cargada del programa entero, ya hecha o no. */
  busiestSets?: number;
}

const MIN_SETS = 1;
const MAX_SETS = 6;

/** Como roundLoad, pero sin subir a 20 kg lo que ya pesaba menos que la barra. */
function scale(kg: number, factor: number, roundTo: number): number {
  if (kg >= BAR_KG) return roundLoad(kg * factor, roundTo);
  return Math.round((kg * factor) / roundTo) * roundTo;
}

const isDeload = (exercise: PrescribedExercise) =>
  exercise.sets.some((s) => s.deload);

/**
 * Cambia los pesos previstos; si no hay ninguno que mover, deja la nota solo
 * en la siguiente vez que toca el ejercicio.
 */
function changeLoad(
  days: PlanDay[],
  slug: string,
  percent: number,
  roundTo: number,
): void {
  const found = [...days]
    .sort((a, b) => a.week - b.week || a.day - b.day)
    .flatMap((d) => d.exercises.filter((e) => e.slug === slug));
  let changed = false;
  for (const exercise of found) {
    if (exercise.notes?.includes(LOAD_NOTE_PREFIX)) {
      const rest = exercise.notes.split(LOAD_NOTE_PREFIX)[0].trim();
      if (rest) exercise.notes = rest;
      else delete exercise.notes;
    }
    for (const set of exercise.sets) {
      if (set.deload || set.weightKg === null) continue;
      const next = scale(set.weightKg, 1 + percent / 100, roundTo);
      const moved = percent > 0 ? next > set.weightKg : next < set.weightKg;
      if (moved && next > 0) {
        set.weightKg = next;
        changed = true;
      }
    }
  }
  const first = found.find((e) => !isDeload(e));
  if (changed || !first) return;
  const note = `${LOAD_NOTE_PREFIX}prueba con ~${Math.abs(percent)} % ${percent > 0 ? 'más' : 'menos'}.`;
  first.notes = [first.notes, note].filter(Boolean).join(' ');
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
      .filter((e) => !isDeload(e) && directGroups[e.slug]?.includes(group))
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

/** Mitad de series; un ejercicio que ya está en descarga no se vuelve a bajar. */
function deloadDay(day: PlanDay, roundTo: number): void {
  for (const exercise of day.exercises) {
    if (isDeload(exercise)) continue;
    exercise.sets = exercise.sets.slice(0, Math.ceil(exercise.sets.length / 2));
    for (const set of exercise.sets) {
      delete set.amrap;
      set.deload = true;
      if (set.rir != null) set.rir += 2;
      if (set.weightKg !== null) {
        set.weightKg = scale(set.weightKg, 0.9, roundTo);
        if (set.pct != null) set.pct = Math.round(set.pct * 0.9 * 10) / 10;
        continue;
      }
      set.reps = Math.min(set.reps, Math.max(5, set.reps - 2));
      if (set.repsMax != null) {
        set.repsMax = Math.max(set.reps, set.repsMax - 2);
      }
    }
    if (
      exercise.sets.some((s) => s.weightKg === null) &&
      !exercise.notes?.includes(DELOAD_NOTE)
    ) {
      exercise.notes = [`${DELOAD_NOTE}.`, exercise.notes]
        .filter(Boolean)
        .join(' ');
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

  const weeks = [...new Set(out.map((d) => d.week))];
  const total = (week: number) =>
    days
      .filter((d) => d.week === week)
      .reduce((sum, d) => sum + d.exercises.reduce((n, e) => n + e.sets.length, 0), 0);
  const busiest = Math.max(context.busiestSets ?? 0, ...weeks.map(total));
  for (const s of accepted) {
    if (s.kind !== 'sets') continue;
    for (const week of weeks) {
      if (s.delta > 0 && total(week) < busiest * 0.75) continue;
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
        deloadDay(day, roundTo);
      }
    }
  }
  // Después de la descarga: el ajuste espera a la primera semana normal.
  for (const s of accepted) {
    if (s.kind === 'load') {
      changeLoad(out, s.slug, s.percent, roundTo);
    } else if (s.kind === 'max') {
      const max = context.trainingMaxAfter[s.lift] ?? s.toKg;
      const before = context.trainingMaxBefore[s.lift];
      if (max === before) continue;
      for (const day of out) {
        for (const exercise of day.exercises) {
          if (liftOf(exercise.slug) !== s.lift) continue;
          for (const set of exercise.sets) {
            if (set.pct == null) continue;
            // El sumo puede llevar su propio factor: se escala lo que tenía.
            set.weightKg =
              exercise.slug !== s.lift && before && set.weightKg !== null
                ? roundLoad((set.weightKg * max) / before, roundTo)
                : roundLoad((max * set.pct) / 100, roundTo);
          }
        }
      }
    }
  }
  return out;
}
