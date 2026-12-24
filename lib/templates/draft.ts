/**
 * Borrador de una rutina mientras se edita en el teléfono.
 *
 * Funciones puras, sin red. Una superserie son ejercicios seguidos
 * con el mismo número; los campos numéricos se guardan como texto
 * para poder dejarlos vacíos (sin objetivo).
 */
import type { ExerciseRow } from '../exercises/search';
import type { TemplateCreateInput, TemplateDetail } from './types';

export const REST_OPTIONS = [60, 90, 120, 180, 240, 300];
export const MAX_EXERCISES = 30;

export interface DraftExercise {
  key: string;
  exerciseId: string;
  name: string;
  imageUrl: string | null;
  sets: string;
  repMin: string;
  repMax: string;
  rir: string;
  rest: number | null;
  superset: number | null;
  notes: string;
}

export interface RoutineDraft {
  name: string;
  folder: string;
  exercises: DraftExercise[];
}

export const EMPTY_DRAFT: RoutineDraft = {
  name: '',
  folder: '',
  exercises: [],
};

const text = (value: number | null | undefined) =>
  value == null ? '' : String(value);

export function draftFromTemplate(template: TemplateDetail): RoutineDraft {
  const sorted = [...template.exercises].sort(
    (a, b) => a.position - b.position,
  );
  return {
    name: template.name,
    folder: template.folder,
    exercises: renumberSupersets(
      sorted.map((ex) => ({
        key: ex.id ?? ex.exercise_id,
        exerciseId: ex.exercise_id,
        name: ex.exercise_name ?? ex.exercise_id,
        imageUrl: ex.imageUrl ?? null,
        sets: text(ex.target_sets),
        repMin: text(ex.target_rep_min),
        repMax: text(ex.target_rep_max),
        rir: text(ex.target_rir),
        rest: ex.target_rest_s ?? null,
        superset: ex.superset ?? null,
        notes: ex.notes ?? '',
      })),
    ),
  };
}

/** Añade al final con los valores por defecto; no repite ejercicios. */
export function addExercise(
  list: DraftExercise[],
  exercise: ExerciseRow,
): DraftExercise[] {
  const id = exercise.id;
  if (!id || list.some((item) => item.exerciseId === id)) return list;
  return [
    ...list,
    {
      key: id,
      exerciseId: id,
      name: exercise.name,
      imageUrl: exercise.imageUrl ?? null,
      sets: '3',
      repMin: '8',
      repMax: '12',
      rir: '2',
      rest: 120,
      superset: null,
      notes: '',
    },
  ];
}

/** Tramos seguidos: una superserie, o un ejercicio suelto. */
export function supersetBlocks<T extends { superset?: number | null }>(
  list: T[],
): T[][] {
  const blocks: T[][] = [];
  for (const item of list) {
    const last = blocks[blocks.length - 1];
    if (last && item.superset != null && last[0].superset === item.superset) {
      last.push(item);
    } else {
      blocks.push([item]);
    }
  }
  return blocks;
}

/** 1, 2, 3… en orden; un ejercicio solo no es superserie. */
export function renumberSupersets<T extends { superset?: number | null }>(
  list: T[],
): T[] {
  let next = 0;
  return supersetBlocks(list).flatMap((block) => {
    const superset = block.length > 1 ? ++next : null;
    return block.map((item) => ({ ...item, superset }));
  });
}

/** 0 → "Superserie A". */
export function supersetLabel(index: number): string {
  return `Superserie ${String.fromCharCode(65 + index)}`;
}

export function removeExercise(
  list: DraftExercise[],
  index: number,
): DraftExercise[] {
  return renumberSupersets(list.filter((_, i) => i !== index));
}

/**
 * Sube (-1) o baja (1) sin romper superseries: dentro de una cambia
 * el orden; en su borde, se mueve el bloque entero por encima del
 * bloque vecino.
 */
export function moveExercise(
  list: DraftExercise[],
  index: number,
  direction: -1 | 1,
): DraftExercise[] {
  const item = list[index];
  const neighbor = list[index + direction];
  if (!item || !neighbor) return list;
  if (item.superset != null && item.superset === neighbor.superset) {
    const next = [...list];
    next[index] = neighbor;
    next[index + direction] = item;
    return next;
  }
  const blocks = supersetBlocks(list);
  const at = blocks.findIndex((block) => block.includes(item));
  [blocks[at], blocks[at + direction]] = [blocks[at + direction], blocks[at]];
  return renumberSupersets(blocks.flat());
}

export function canMove(
  list: DraftExercise[],
  index: number,
  direction: -1 | 1,
): boolean {
  return list[index + direction] !== undefined;
}

export function isJoinedWithPrevious(
  list: DraftExercise[],
  index: number,
): boolean {
  const current = list[index]?.superset;
  return current != null && list[index - 1]?.superset === current;
}

export function joinWithPrevious(
  list: DraftExercise[],
  index: number,
): DraftExercise[] {
  const item = list[index];
  const previous = list[index - 1];
  if (!item || !previous || isJoinedWithPrevious(list, index)) return list;
  // Número provisional; renumberSupersets pone el definitivo.
  const target = previous.superset ?? 0;
  return renumberSupersets(
    list.map((other, i) =>
      i === index - 1 ||
      i === index ||
      (item.superset != null && other.superset === item.superset)
        ? { ...other, superset: target }
        : other,
    ),
  );
}

/** Corta la superserie entre este ejercicio y el anterior. */
export function splitFromPrevious(
  list: DraftExercise[],
  index: number,
): DraftExercise[] {
  if (!isJoinedWithPrevious(list, index)) return list;
  const group = list[index].superset;
  return renumberSupersets(
    list.map((item, i) =>
      i >= index && item.superset === group ? { ...item, superset: 0 } : item,
    ),
  );
}

function inRange(value: string, min: number, max: number): boolean {
  if (value === '') return true;
  const n = Number(value);
  return Number.isInteger(n) && n >= min && n <= max;
}

/** El primer problema que impide guardar, o null. */
export function validateDraft(draft: RoutineDraft): string | null {
  const name = draft.name.trim();
  if (!name) return 'Ponle nombre a la rutina.';
  if (name.length > 100) return 'El nombre admite hasta 100 caracteres.';
  if (draft.folder.trim().length > 50) {
    return 'La carpeta admite hasta 50 caracteres.';
  }
  if (draft.exercises.length > MAX_EXERCISES) {
    return `Una rutina admite hasta ${MAX_EXERCISES} ejercicios.`;
  }
  for (const ex of draft.exercises) {
    if (!inRange(ex.sets, 1, 20)) return `${ex.name}: series de 1 a 20.`;
    if (!inRange(ex.repMin, 1, 100) || !inRange(ex.repMax, 1, 100)) {
      return `${ex.name}: repeticiones de 1 a 100.`;
    }
    if (ex.repMin && ex.repMax && Number(ex.repMin) > Number(ex.repMax)) {
      return `${ex.name}: las reps mínimas superan a las máximas.`;
    }
    if (!inRange(ex.rir, 0, 10)) return `${ex.name}: RIR de 0 a 10.`;
    if (ex.notes.trim().length > 500) {
      return `${ex.name}: las notas admiten hasta 500 caracteres.`;
    }
  }
  return null;
}

/** Cuerpo de POST y PUT /api/templates. */
export function draftToPayload(draft: RoutineDraft): TemplateCreateInput {
  const number = (value: string) =>
    value === '' ? undefined : Number(value);
  return {
    name: draft.name.trim(),
    folder: draft.folder.trim(),
    exercises: renumberSupersets(draft.exercises).map((ex, position) => ({
      exercise_id: ex.exerciseId,
      position,
      target_sets: number(ex.sets),
      target_rep_min: number(ex.repMin),
      target_rep_max: number(ex.repMax),
      target_rir: number(ex.rir),
      target_rest_s: ex.rest ?? undefined,
      superset: ex.superset,
      notes: ex.notes.trim(),
    })),
  };
}
