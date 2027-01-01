/** La rutina que un coach le arma a su atleta: semana por semana, con pesos de esa persona. Puro. */
import { estimateOneRepMax } from '../prs/brzycki';
import type { PlannedSet, PrescribedExercise } from '../programs/types';

export const MAX_WEEKS = 16;
export const MAX_DAY_EXERCISES = 15;
export const MAX_ROUTINE_NOTE = 500;
/** En la prescripción, un ejercicio que no es de la biblioteca: `propio:<id>`. */
export const OWN = 'propio:';
export const ownId = (slug: string): string | null => (slug.startsWith(OWN) ? slug.slice(OWN.length) : null);

/** Un ejercicio en una semana. */
export interface Cell {
  sets: number;
  reps: number;
  /** Rango: de `reps` a `repsMax`. */
  repsMax: number | null;
  /** null: que la app lo sugiera por lo último que hizo. */
  kg: number | null;
  rir: number | null;
  deload: boolean;
}

export interface RoutineExercise {
  exerciseId: string;
  name: string;
  restS: number;
  notes: string;
  /** Una por semana. */
  cells: Cell[];
}

export interface RoutineDay {
  /** 0 = lunes. */
  weekday: number;
  title: string;
  exercises: RoutineExercise[];
}

const round = (kg: number, to: number) => Math.round(kg / to) * to;

/** La misma descarga que usa la rutina a la medida (lib/planner/apply.ts): mitad de series, 10 % menos y más lejos del fallo. */
const lighten = (cell: Cell): Cell => ({
  ...cell,
  sets: Math.ceil(cell.sets / 2),
  kg: cell.kg === null ? null : Math.max(0, round(cell.kg * 0.9, 2.5)),
  rir: cell.rir === null ? null : Math.min(10, cell.rir + 2),
  deload: true,
});

/** Llena todas las semanas desde la primera: sube `step` kg cada una y, si se pide, la última descarga. */
export function fillWeeks(first: Cell, weeks: number, { step, deload }: { step: number; deload: boolean }): Cell[] {
  const at = (week: number): Cell => ({
    ...first,
    deload: false,
    kg: first.kg === null ? null : Math.max(0, Math.round((first.kg + step * week) * 100) / 100),
  });
  return Array.from({ length: weeks }, (_, week) =>
    deload && weeks > 1 && week === weeks - 1 ? lighten(at(week - 1)) : at(week),
  );
}

/** Al alargar se repite la última semana que no es de descarga; al acortar se quitan las del final. */
export function resizeWeeks(cells: Cell[], weeks: number): Cell[] {
  if (cells.length >= weeks) return cells.slice(0, weeks);
  const last = [...cells].reverse().find((cell) => !cell.deload) ?? cells[cells.length - 1];
  return [...cells, ...Array.from({ length: weeks - cells.length }, () => ({ ...last, deload: false }))];
}

export const setsOf = ({ sets, reps, repsMax, kg, rir, deload }: Cell): PlannedSet[] =>
  Array.from({ length: sets }, () => ({
    reps,
    repsMax: repsMax !== null && repsMax > reps ? repsMax : null,
    weightKg: kg,
    rir,
    ...(deload && { deload: true }),
  }));

/** Pasado esto de lo que da su máximo estimado, se avisa: puede ser un error de dedo. */
const MARGIN = 1.05;

/** El máximo que haría falta para ese peso contra el que se le conoce; null si cabe o no se sabe. */
export function tooHeavy(cell: Cell, maxKg: number | null): number | null {
  if (cell.kg === null || cell.kg <= 0 || !maxKg) return null;
  // Con más de 10 repeticiones no hay estimación; con 10 pide menos de lo real: si ni así cabe, no cabe.
  const needs = estimateOneRepMax(cell.kg, Math.min(10, cell.reps + (cell.rir ?? 0)));
  return needs !== null && needs > maxKg * MARGIN ? Math.round(needs) : null;
}

/** Con qué empezar por su máximo estimado (Brzycki al revés), hacia abajo; null si no se le conoce. */
export function startKg({ reps, rir }: Cell, maxKg: number | null): number | null {
  if (!maxKg) return null;
  const toFailure = Math.min(20, reps + (rir ?? 0));
  return Math.max(2.5, Math.floor((maxKg * (37 - toFailure)) / 36 / 2.5 + 1e-9) * 2.5);
}

export interface PlannedDay {
  week: number;
  /** El n-ésimo día de su semana, de lunes a domingo. */
  day: number;
  title: string;
  prescription: PrescribedExercise[];
}

/** Todas las semanas ya escritas, como las guarda un programa. `slugOf`: cómo se llama cada ejercicio ahí. */
export function planDays(days: RoutineDay[], weeks: number, slugOf: (exerciseId: string) => string): PlannedDay[] {
  const ordered = [...days].sort((a, b) => a.weekday - b.weekday);
  return Array.from({ length: weeks }, (_, week) =>
    ordered.map((day, i) => ({
      week: week + 1,
      day: i + 1,
      title: day.title,
      prescription: day.exercises.map((e) => ({
        slug: slugOf(e.exerciseId),
        name: e.name,
        sets: setsOf(e.cells[week]),
        restS: e.restS,
        ...(e.notes && { notes: e.notes }),
      })),
    })),
  ).flat();
}
