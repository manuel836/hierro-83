/**
 * Alternativas a un ejercicio: mismo músculo, preferiblemente con otro
 * equipo. Pura, sin red; opera sobre la biblioteca ya cargada.
 */
import { muscleGroupsOf, normalize, type ExerciseRow } from './search';

export type SwapReason = 'unavailable' | 'dislike';

type Candidate = ExerciseRow & {
  /** La lista de la biblioteca no la trae; si viene, se tiene en cuenta. */
  difficulty?: 'beginner' | 'intermediate' | 'advanced' | null;
};

export interface Alternative {
  exercise: ExerciseRow;
  /** «Mismo músculo, con mancuernas». */
  why: string;
}

const LEVELS = { beginner: 0, intermediate: 1, advanced: 2 };
/** Acompañan a casi cualquier equipo: no dicen con qué se carga. */
const SUPPORT = new Set(['banco']);
const PLACED = new Set(['maquina', 'polea', 'multipower', 'prensa', 'suelo']);

const gear = (row: ExerciseRow) => row.equipment.map(normalize).sort();

function sharedMuscles(a: ExerciseRow, b: ExerciseRow): number {
  // Los ejercicios propios no traen músculos: se comparan por grupo.
  const detailed = a.primary_muscles?.length && b.primary_muscles?.length;
  const mine = detailed ? a.primary_muscles! : muscleGroupsOf(a);
  const theirs = new Set(detailed ? b.primary_muscles! : muscleGroupsOf(b));
  return mine.filter((m) => theirs.has(m)).length;
}

function whyText(row: ExerciseRow): string {
  const main = row.equipment.find((e) => !SUPPORT.has(normalize(e)));
  if (!main) return 'Mismo músculo, sin equipo';
  const place = PLACED.has(normalize(main)) ? 'en' : 'con';
  return `Mismo músculo, ${place} ${main}`;
}

export function alternativesTo(
  exercise: Candidate,
  library: Candidate[],
  {
    exclude = [],
    limit = 6,
    reason = 'unavailable',
  }: { exclude?: string[]; limit?: number; reason?: SwapReason } = {},
): Alternative[] {
  const skip = new Set(exclude);
  const original = gear(exercise);
  const loads = new Set(original.filter((e) => !SUPPORT.has(e)));
  const level = exercise.difficulty ? LEVELS[exercise.difficulty] : null;

  return library
    .filter(
      (row) =>
        row.id &&
        row.id !== exercise.id &&
        !skip.has(row.id) &&
        (!row.category ||
          row.category === 'strength' ||
          row.category === exercise.category) &&
        !(
          reason === 'unavailable' &&
          original.length > 0 &&
          gear(row).join() === original.join()
        ),
    )
    .map((row) => ({
      row,
      shared: sharedMuscles(exercise, row),
      sameGear: gear(row).some((e) => loads.has(e)) ? 1 : 0,
      otherMechanic:
        exercise.mechanic && row.mechanic !== exercise.mechanic ? 1 : 0,
      distance:
        level != null && row.difficulty
          ? Math.abs(LEVELS[row.difficulty] - level)
          : 1,
    }))
    .filter((c) => c.shared > 0)
    .sort(
      (a, b) =>
        b.shared - a.shared ||
        a.sameGear - b.sameGear ||
        a.otherMechanic - b.otherMechanic ||
        a.distance - b.distance ||
        a.row.name.localeCompare(b.row.name, 'es'),
    )
    .slice(0, limit)
    .map(({ row }) => ({ exercise: row, why: whyText(row) }));
}
