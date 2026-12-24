/**
 * Series efectivas por grupo muscular y semana (puro): 1 por músculo
 * principal y 0.5 por secundario; cada grupo cuenta una sola vez por
 * serie, con el valor más alto. El calentamiento no cuenta.
 */
import {
  MUSCLE_GROUPS,
  groupsOf,
  type MuscleGroup,
} from '../exercises/muscles';
import { normalize } from '../exercises/search';
import { weekStartOf } from './calendar';

export interface ExerciseMuscles {
  primary_muscles?: string[] | null;
  secondary_muscles?: string[] | null;
  muscle_groups?: string[] | null;
}

export interface VolumeSet {
  exerciseId: string;
  /** Fecha local de la sesión. */
  date: string;
  isWarmup: boolean;
}

export interface WeeklySets {
  weekStart: string;
  groups: Partial<Record<MuscleGroup, number>>;
}

const GROUP_BY_NAME = new Map<string, MuscleGroup>([
  ...MUSCLE_GROUPS.map((g) => [normalize(g), g] as const),
  ['piernas', 'cuádriceps'],
]);

export function setGroups(exercise: ExerciseMuscles): Map<MuscleGroup, number> {
  const out = new Map<MuscleGroup, number>();
  for (const g of groupsOf(exercise.secondary_muscles ?? [])) out.set(g, 0.5);
  const primary = exercise.primary_muscles ?? [];
  // Un ejercicio propio no tiene músculos: se usan sus grupos.
  const direct = primary.length
    ? groupsOf(primary)
    : (exercise.muscle_groups ?? []).flatMap(
        (name) => GROUP_BY_NAME.get(normalize(name)) ?? [],
      );
  for (const g of direct) out.set(g, 1);
  return out;
}

/** Una entrada por semana pedida, aunque no tenga series. */
export function weeklySetsByGroup(
  sets: readonly VolumeSet[],
  exercises: ReadonlyMap<string, ExerciseMuscles>,
  weekStarts: readonly string[],
): WeeklySets[] {
  const weeks = new Map<string, WeeklySets['groups']>(
    weekStarts.map((w) => [w, {}]),
  );
  for (const set of sets) {
    const groups = weeks.get(weekStartOf(set.date));
    const exercise = exercises.get(set.exerciseId);
    if (set.isWarmup || !groups || !exercise) continue;
    for (const [group, value] of setGroups(exercise)) {
      groups[group] = (groups[group] ?? 0) + value;
    }
  }
  return [...weeks].map(([weekStart, groups]) => ({ weekStart, groups }));
}

export type VolumeLevel = 'bajo el mínimo' | 'eficiente' | 'alto' | 'muy alto';

/** Series fraccionales por músculo y semana (Pelland et al., 2026). */
export function volumeLevel(sets: number): VolumeLevel {
  if (sets < 4) return 'bajo el mínimo';
  if (sets <= 10) return 'eficiente';
  return sets <= 18 ? 'alto' : 'muy alto';
}
